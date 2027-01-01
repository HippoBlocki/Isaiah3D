'use strict';
const assert = require('node:assert/strict');
const fuzzy = require('../lib/fuzzy');

// Isolate assistant-extra from the live database so each catalog edge case is deterministic.
const corePath = require.resolve('../lib/core');
let catalog = [];
let productRecord = null;
const fakeQ = {
  all(sql) {
    if (/SELECT DISTINCT color FROM spools/i.test(sql)) return [];
    if (/SELECT name FROM categories/i.test(sql)) return [];
    if (/SELECT name,tags FROM products/i.test(sql)) return catalog.map(({name,tags}) => ({name,tags}));
    if (/FROM products/i.test(sql)) return catalog;
    return [];
  },
  get(sql, ...args) {
    if (/SELECT COUNT\(\*\) c FROM ai_kb/i.test(sql)) return { c: 0 };
    if (/SELECT COUNT\(\*\) c FROM products/i.test(sql)) return { c: catalog.length };
    if (/SELECT v FROM site_config/i.test(sql)) return null;
    if (/FROM products WHERE slug/i.test(sql)) return productRecord && productRecord.slug === args[0] ? productRecord : null;
    return null;
  },
  run() { return { lastInsertRowid: 1 }; },
};
require.cache[corePath] = {
  id: corePath,
  filename: corePath,
  loaded: true,
  exports: {
    db: { exec() {} },
    q: fakeQ,
    nowIso: () => '2026-12-31T00:00:00.000Z',
    J: (value, fallback) => { try { return JSON.parse(value); } catch { return fallback; } },
    getSetting: (key) => 'PAYMENT_INFO_SENTINEL:' + key,
    storeState: () => ({ weekday: 'Tuesday', canOrder: true, paused: false, reason: '' }),
    productView: (product) => product,
    estimate: () => ({ how: [], dims: [20,20,20], grams: 5, material: 'PLA', minutes: 60, price_cents: 300, checks: [{value:'printable'}], verdict:'ok' }),
    shapeFromText: () => 'figurine',
    availableColorsFor: () => [],
    COLOR_HEX: {},
    fmtMinutes: () => '1 hour 30 minutes',
  },
  children: [],
  paths: [],
};
const assistant = require('../lib/assistant-extra');
const result = () => ({ reply: '', products: [], links: [] });

// Critical store/assistant words should never be silently changed by typo correction.
for (const phrase of [
  'Is the AI assistant free to use?',
  'Find free STL models online',
  'Search Thingiverse for a dragon'
]) {
  const corrected = fuzzy.correct(phrase, new Set(['free','ai','assistant','stl','thingiverse','dragon']));
  assert.equal(corrected.text, phrase, 'Critical wording must remain unchanged: ' + phrase);
}


// A budget recommendation must not throw when the shop has no published products.
catalog = [];
let res = result();
assert.equal(
  assistant.smart('What are the cheapest models under $5?', 'what are the cheapest models under $5?', res, { maxPrice: 5 }, {}),
  true,
  'Empty-catalog recommendation should produce a direct answer'
);
assert.match(res.reply, /published products/i);
assert.equal(res.products.length, 0);
assert.ok(res.links.some((link) => link.url === '#/studio'));

// A fantasy request must not be answered with unrelated desk products.
catalog = [{
  id: 1, name: 'Desk Organizer', status: 'published', category: { name: 'Desk' },
  tags: 'desk office', price_cents: 300, dims: '40 mm', size_mm: 40,
  made_to_order: false, colors: [], sales: 1,
}];
res = result();
assert.equal(
  assistant.smart('Recommend a dragon', 'recommend a dragon', res, {}, {}),
  false,
  'Unmatched themed suggestions should fall through to ordinary catalog search'
);
assert.equal(res.products.length, 0);

// Matching themes still return products from the relevant catalog category.
catalog = [{
  id: 2, name: 'Fantasy Dragon', status: 'published', category: { name: 'Fantasy' },
  tags: 'dragon fantasy', price_cents: 500, dims: '60 mm', size_mm: 60,
  made_to_order: true, colors: [{ name: 'Blue', available: true }], sales: 3,
}];
res = result();
assert.equal(assistant.smart('Recommend a dragon', 'recommend a dragon', res, {}, {}), true);
assert.equal(res.products[0].id, 2);
assert.match(res.reply, /fantasy-themed designs/i);

// Printing advice must avoid the previous conflicting printer-specific ranges and open-flame advice.
res = result();
assert.equal(assistant.faq('My print has stringing', res), true);
assert.match(res.reply, /printer-specific/i);
assert.match(res.reply, /Do not use a flame or heat gun/i);
assert.doesNotMatch(res.reply, /try 4–6 mm|try 0\.5–1 mm|clean.*(?:heat gun|lighter)/i);

// The bot must accurately describe what it is, rather than imply an external AI connection.
res = result();
assert.equal(assistant.smart('Are you an AI?', 'are you an ai?', res, {}, {}), true);
assert.match(res.reply, /rule-based helper/i);
assert.match(res.reply, /not a connected general-purpose AI model/i);
for (const question of [
  'Are you AI?',
  'Are you a bot?',
  'What kind of AI are you?',
  'Are you a generative AI?',
  'What type of assistant are you?'
]) {
  res = result();
  assert.equal(assistant.smart(question, question.toLowerCase(), res, {}, {}), true, question);
  assert.match(res.reply, /rule-based helper/i, question);
  assert.match(res.reply, /not a connected general-purpose AI model/i, question);
}


/* Difficult-question coverage: answer every relevant FAQ topic, without confusing
   an unrelated word such as "support" with 3D-print support structures. */
res = result();
assert.equal(assistant.faq(
  'Can I use PLA outdoors, is it food safe, and will it be strong enough for a phone stand?',
  res
), true);
assert.match(res.reply, /Outdoor suitability depends/i);
assert.match(res.reply, /Do not assume an ordinary FDM print is food-safe/i);
assert.match(res.reply, /cannot give a safe weight rating/i);
assert.ok((res.reply.match(/\n\n/g) || []).length >= 2, 'Multi-topic answer should keep the topics separate');

res = result();
assert.equal(assistant.faq('The website support team has not replied yet.', res), false,
  'Generic customer-support wording must not trigger slicer-support advice');

res = result();
assert.equal(assistant.faq('My order arrived damaged and the print broke.', res), false,
  'Order damage must be routed to order support, not generic strength advice');

res = result();
assert.equal(assistant.faq('Can I use PETG outdoors and do I need supports for an overhang?', res), true);
assert.match(res.reply, /Outdoor suitability depends/i);
assert.match(res.reply, /temporary structures/i);

res = result();
assert.equal(assistant.faq('Is the AI assistant free, and does that mean the physical print is free?', res), true);
assert.match(res.reply, /free to use/i);
assert.match(res.reply, /physical print free/i);




(async () => {
  const customerAssistant = require('../lib/assistant');

  // A free STL search must not be mistaken for a question about payment/pickup.
  let routed = await customerAssistant.assist('Where can I find free STL models of a dragon?');
  assert.match(routed.reply, /Here are places to look/i);
  assert.ok(routed.links.some((link) => /Thingiverse/i.test(link.label)));
  assert.ok(routed.links.some((link) => link.url.includes('free%20STL%20models%20of%20dragon')), 'External search links should preserve the requested model terms');
  assert.doesNotMatch(routed.reply, /PAYMENT_INFO_SENTINEL/);

  // The assistant and Studio are free, but the physical print is still priced.
  routed = await customerAssistant.assist('Is the AI assistant free to use?');
  assert.match(routed.reply, /free to use/i);
  assert.match(routed.reply, /physical print free/i);

  // Product-page questions should return all of the requested known details.
  productRecord = {
    id: 91, slug: 'test-dragon', name: 'Test Dragon', price_cents: 525,
    dims: '60 × 40 × 30 mm', size_mm: 60, print_min: 90, weight_g: 14,
    filament_g: 18, filament_m: 6, material: 'PLA', compat_materials: 'PETG',
    colors: [{name:'Blue',available:true},{name:'Red',available:false}],
    made_to_order: true, stock: 0,
  };
  routed = await customerAssistant.assist(
    'What colors are available, how much does it cost, what size is it, and how long to print?',
    { product_slug: 'test-dragon' }
  );
  assert.match(routed.reply, /Colors available now: Blue/i);
  assert.match(routed.reply, /\$5\.25/);
  assert.match(routed.reply, /60 × 40 × 30 mm/);
  assert.match(routed.reply, /1 hour 30 minutes/i);

  // Missing catalog values must be disclosed, never rendered as undefined/NaN.
  productRecord = {
    id: 92, slug: 'incomplete-model', name: 'Incomplete Model',
    price_cents: 425, colors: [], made_to_order: false,
  };
  routed = await customerAssistant.assist(
    'What colors are available, what size is it, how long to print, what material, weight and price?',
    { product_slug: 'incomplete-model' }
  );
  assert.match(routed.reply, /Color availability is not listed/i);
  assert.match(routed.reply, /Dimensions are not listed/i);
  assert.match(routed.reply, /print-time estimate is not listed/i);
  assert.match(routed.reply, /material is not listed/i);
  assert.match(routed.reply, /Weight and filament-use details are not listed/i);
  assert.match(routed.reply, /\$4\.25/);
  assert.doesNotMatch(routed.reply, /undefined|NaN/i);

  console.log('Assistant quality and difficult routing regression tests passed.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
