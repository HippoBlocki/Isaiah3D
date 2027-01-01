'use strict';
const assert = require('node:assert/strict');

// Isolate assistant-extra from the live database so each catalog edge case is deterministic.
const corePath = require.resolve('../lib/core');
let catalog = [];
require.cache[corePath] = {
  id: corePath,
  filename: corePath,
  loaded: true,
  exports: {
    q: { all: () => catalog },
    productView: (product) => product,
    fmtMinutes: () => '1 minute',
  },
  children: [],
  paths: [],
};
const assistant = require('../lib/assistant-extra');
const result = () => ({ reply: '', products: [], links: [] });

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

console.log('Assistant quality regression tests passed.');
