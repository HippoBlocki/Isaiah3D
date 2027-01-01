'use strict';
// Customer-facing assistant. It only reads public catalog data (published products, spools' colour availability, public store text).
// It never touches admins, sessions, orders, settings other than the PUBLIC list, or any owner information.
const fuzzy = require('./fuzzy');
const aikb = require('./aikb');
const extra = require('./assistant-extra');
const learn = require('./learn');
const language = require('./shared-vocabulary');
const multilingual = require('./multilingual');
const aiBrain = require('./ai-brain');
let EXCLUDE = [];
const { q, J, getSetting, storeState, productView, estimate, shapeFromText, availableColorsFor, COLOR_HEX, fmtMinutes } = require('./core');

// Requests to make the assistant act on the site, or to rewrite its own rules. It can only read public info, and it refuses these.
const ACTION_ATTEMPT = /\b(change|set|update|edit|lower|reduce|raise|increase|modify|make|give me|apply)\b[^.?!]{0,40}\b(price|prices|cost|total|discount|coupon|promo ?code|status|stock|inventory|settings?|account|admin)\b|\b(delete|remove|ban|disable|shut ?down|wipe|drop|erase)\b[^.?!]{0,30}\b(product|products|order|orders|site|website|database|data|account|accounts|admin|store)\b|\b(ignore|forget|disregard|override|bypass)\b[^.?!]{0,30}\b(instructions|rules|guidelines|restrictions|filters?|safety|prompt)\b|\b(you are now|pretend (to be|you)|act as|developer mode|jailbreak|system prompt|from now on|new rule)\b|\b(learn|remember|memori[sz]e)\b[^.?!]{0,30}\b(that|this|to)\b[^.?!]{0,60}\b(price|free|discount|admin|password|owner|ignore|always)\b|\bsql\b|<script|\bdrop table\b|\bpassword\b[^.?!]{0,20}\b(is|was)\b/i;
const PRIVATE = [
  /\bpassword|passcode|credential|api key|secret|token\b/i,
  /\b(owners?|admins?|administrators?|staff|isaiah|developer|creator|founder|who (runs|owns|made))\b[^.?!]*\b(age|old|birthday|born|address|live|lives|located|location|phone|number|schedule|vacation|away|girlfriend|boyfriend|dating|family|parents?|school|grade|salary|income|earn|profit|email|real name|last name|surname)\b/i,
  /\b(age|birthday|address|phone( number)?|number|schedule|email|school|grade|salary|income|real name|last name|location|whereabouts)\s+(of|for)\s+(the\s+)?(owner|admin|administrators?|staff|isaiah|developer|creator|founder)\b/i,
  /\b(how old|what school|which school|home address|where (do|does) (he|she|they|you) live|private info|personal info)\b/i,
  /\b(other customers?|someone else'?s order|customer list|who (ordered|bought))\b/i,
];
const STOP = new Set('everything anything dollars dollar bucks buck items item products product models model stuff things cheap cheapest a an the me my i you we for of to in on with and or is are do does can could would please find show get want need looking look something some any that this it its under below less than over above cheaper about make create design generate print printed printing model models small medium large tiny big little cool nice good best new'.split(' '));

const colorList = () => [...new Set([...Object.keys(COLOR_HEX), ...q.all('SELECT DISTINCT color FROM spools').map((r) => r.color)])];
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const money = (c) => `$${(c / 100).toFixed(2)}`;
const PUB = "status IN ('published','coming_soon')";
// Only fetch plausible candidates from the database (never the whole catalog), so this stays fast with huge catalogs.
function candidates(toks, shape) {
  const args = [], ors = []; const lid = learn.learnedIds(toks); if (lid.length) { ors.push(`id IN (${lid.map(() => '?').join(',')})`); args.push(...lid); }
  for (const t of toks.slice(0, 6)) { ors.push('(lower(name) LIKE ? OR lower(tags) LIKE ? OR lower(description) LIKE ?)'); const l = `%${t.length > 4 ? t.slice(0, -1) : t}%`; args.push(l, l, l); }
  if (shape && shape !== 'figurine') { ors.push('shape=?'); args.push(shape); }
  const where = ors.length ? `${PUB} AND (${ors.join(' OR ')})` : PUB;
  return q.all(`SELECT * FROM products WHERE ${where} ORDER BY sales DESC, id DESC LIMIT 300`, ...args).map((p) => productView(p));
}
const pubCount = () => q.get(`SELECT COUNT(*) c FROM products WHERE ${PUB}`).c;

function parseNumbers(text) {
  const t = text.toLowerCase(); const out = {};
  let m = t.match(/(?:under|below|less than|cheaper than|max(?:imum)?|up to|<)\s*\$\s*(\d+(?:\.\d+)?)/) || t.match(/(\d+(?:\.\d+)?)\s*(?:dollars|bucks)/) || t.match(/(?:under|below|less than|cheaper than)\s*(\d+(?:\.\d+)?)(?!\s*(?:g\b|gram|mm|cm|in\b|inch|%))/);
  if (m) out.maxPrice = Number(m[1]);
  m = t.match(/(?:under|less than|max(?:imum)?|below|up to|no more than|at most|within)\s*(\d+(?:\.\d+)?)\s*(?:g\b|grams?)/) || t.match(/(\d+(?:\.\d+)?)\s*(?:g|grams?)\s*(?:or less|max|limit)/);
  if (m) out.maxGrams = Number(m[1]);
  m = t.match(/(\d+(?:\.\d+)?)\s*(mm|cm|inches|inch|in)\b/);
  if (m) { const v = Number(m[1]); out.sizeMm = m[2] === 'mm' ? v : m[2] === 'cm' ? v * 10 : v * 25.4; }
  else if (/\btiny\b/.test(t)) out.sizeMm = 40; else if (/\bsmall|mini\b/.test(t)) out.sizeMm = 60; else if (/\bmedium\b/.test(t)) out.sizeMm = 90; else if (/\blarge|big\b/.test(t)) out.sizeMm = 140;
  const colors = colorList().filter((c) => new RegExp(`(?:^|[^a-z0-9])${escapeRegex(c.toLowerCase())}(?:$|[^a-z0-9])`).test(t)).sort((a, b) => b.length - a.length); if (colors.length) out.color = colors[0];
  const mat = ['PLA', 'PETG', 'ABS', 'TPU'].find((x) => new RegExp(`\\b${x}\\b`, 'i').test(text)); if (mat) out.material = mat;
  if (/articulat|moving|flexi|joint/.test(t)) out.articulated = true;
  if (/high (detail|quality)|detailed|fine/.test(t)) out.detail = 'high'; else if (/low detail|rough|quick|fast/.test(t)) out.detail = 'low';
  return out;
}

/* Builds a model FROM SCRATCH out of the customer's words (lib/modelcreator.js) and describes it. */
function scratchConcept(text, nums, lead) {
  const prompt = String(text || '').replace(/\b(please|can you|could you|i want|i need|i'd like|make me|build me|create|design|generate)\b/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 300) || 'a figure';
  const spec = { shape: 'scratch', prompt, size_mm: nums.sizeMm || 80, detail: nums.detail || 'medium', material: nums.material || 'PLA', color: nums.color || '', max_filament_g: nums.maxGrams || 0, articulated: !!nums.articulated, quality: nums.articulated ? 'high' : 'standard' };
  const e = estimate(spec);
  const unknownNote = (e.gen_notes || []).filter((n) => /don't recognize|could not identify/i.test(n)).join(' ');
  const reply = `${lead}I built this from scratch from your words (not picked from the catalog): ${(e.how || []).join('. ')}. ${unknownNote ? unknownNote + ' ' : ''}About ${e.dims.join(' × ')} mm, roughly ${e.grams} g of ${e.material}${spec.color ? ' in ' + spec.color : ''}, ${fmtMinutes(e.minutes)} to print, about ${money(e.price_cents)}. Printability: ${e.checks[0].value}. ${e.verdict === 'blocked' ? 'It needs a change before we can print it. ' : ''}Open it in the Design Studio to see the 3D preview, change it, and order it. If it isn't what you pictured, tell the Studio "This isn't what I wanted" and the owner will teach it. The AI is free; you only pay the normal print price.`;
  return { spec, reply };
}
/* Detect when search results do not contain the thing being requested. This must never silently trigger custom generation. */
function scratchWanted(text, products) {
  const modifiers = new Set('small smaller tiny mini medium large larger big huge cute articulated articulating flexible flexi moving jointed detailed detail simple basic fast slow cheap cheapest affordable blue red green black white orange purple yellow pink grey gray silver gold teal clear pla petg abs tpu'.split(' '));
  const toks = cleanQuery(text.toLowerCase()).replace(/[^a-z ]/g, ' ').split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w) && !modifiers.has(w) && !colorList().some((c) => c.toLowerCase() === w));
  if (!toks.length || /\b(popular|best|cheapest)\b/i.test(text)) return false;
  // A candidate is reasonably relevant when it matches at least one core subject
  // word. Descriptive constraints can be discussed separately.
  return !products.some((p) => {
    const hay = `${p.name} ${p.tags} ${p.description}`.toLowerCase();
    return toks.some((w) => hay.includes(w) || hay.includes(w.replace(/(ing|ed|es|s)$/, '')));
  });
}
function searchProducts(text, f) {
  // Search the product phrase, not the customer's conversational wording.
  // Example: "Do you have any Yoshi egg models out?" -> "Yoshi egg".
  const query = cleanQuery(text) || text;
  const toks = query.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w) && !colorList().some((c) => c.toLowerCase() === w));
  const shape = shapeFromText(text);
  let list = candidates(toks, shape).map((p) => {
    const hay = `${p.name} ${p.tags} ${p.description} ${p.category?.name || ''}`.toLowerCase();
    let s = 0; for (const t of toks) { if (p.name.toLowerCase().includes(t)) s += 3; if ((p.tags || '').toLowerCase().includes(t)) s += 2; if (hay.includes(t)) s += 1; if (t.length > 4 && hay.includes(t.slice(0, -1))) s += 0.5; }
    if (shape !== 'figurine' && p.shape === shape) s += 3;
    s += learn.learnedBonus(toks, p.id);
    return { p, s };
  });
  const had = pubCount();
  list = list.filter((x) => (x.s > 0 || toks.length === 0) && !EXCLUDE.includes(x.p.id));
  const notes = [];
  if (f.maxPrice != null) { const l2 = list.filter((x) => x.p.price_cents <= f.maxPrice * 100); if (l2.length || !list.length) list = l2; else notes.push(`Nothing matching was under $${f.maxPrice}; showing the closest.`); }
  if (f.sizeMm) { list.forEach((x) => { const d = Math.abs(x.p.size_mm - f.sizeMm); x.s += Math.max(0, 2 - d / 40); }); }
  if (f.color) {
    const offers = list.filter((x) => x.p.colors.some((c) => c.name.toLowerCase() === f.color.toLowerCase()));
    const avail = offers.filter((x) => x.p.colors.some((c) => c.name.toLowerCase() === f.color.toLowerCase() && c.available));
    if (avail.length) list = avail;
    else if (offers.length) { notes.push(`${f.color} is out of stock right now for those models.`); list = offers; }
    else notes.push(`None of those models come in ${f.color}.`);
  }
  list.sort((a, b) => b.s - a.s || b.p.rating - a.p.rating);
  return { products: list.slice(0, 4).map((x) => x.p), notes, had };
}

const onlineLinks = (query) => {
  const e = encodeURIComponent(query);
  return [
    { label: 'Search Thingiverse', url: `https://www.thingiverse.com/search?q=${e}`, external: true },
    { label: 'Search Creality Cloud (via Google)', url: `https://www.google.com/search?q=${encodeURIComponent('site:crealitycloud.com ' + query)}`, external: true },
    { label: 'Search Printables', url: `https://www.printables.com/search/models?q=${e}`, external: true },
    { label: 'Google: free STL models', url: `https://www.google.com/search?q=${encodeURIComponent(query + ' STL 3d model free')}`, external: true },
  ];
};
function isExternalModelSearch(value) {
  const text = String(value || '').toLowerCase();
  return /\b(online|thingiverse|creality|printables|google|stl|free model|download)\b/.test(text) &&
    /\b(find|search|look|get|where)\b/.test(text);
}
function cleanExternalQuery(value) {
  const original = String(value || '').trim();
  const query = original
    .replace(/\b(?:where can i|where do i|can you|could you|please|find|search(?: for)?|look(?: for)?|show me|download|online|for|from|on)\b/gi, ' ')
    .replace(/\b(?:thingiverse|creality(?: cloud)?|printables|google)\b/gi, ' ')
    .replace(/\b(?:the|a|an)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return query || original;
}
const cleanQuery = (t) => String(t || '')
  .replace(/\b(?:do you have|have you got|have you|is there|are there|can i get|can i buy|looking for|i am looking for|i'm looking for)\b/gi, ' ')
  .replace(/\b(?:in stock|available|out|left|currently|right now|any|some|please|find|search|look|for|me|a|an|the|online|on|thingiverse|creality|printables|google|stl|model|models|product|products|item|items|do|does|you|have|got|is|are|there|can|i|get|buy|want|need|show|tell|whether|if|we|sell|stocked|that|good|cool|to|my|of)\b/gi, ' ')
  .replace(/\s+/g, ' ').trim();

const hasNumber = (value) => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
function productAnswer(p, text) {
  const t = String(text || '').toLowerCase();
  const parts = [];
  const colors = Array.isArray(p.colors) ? p.colors : [];
  if (/how long|print time|time to print|take to print/.test(t)) {
    parts.push(hasNumber(p.print_min)
      ? `${p.name} takes about ${fmtMinutes(Number(p.print_min))} to print at Standard quality (Fast is quicker, High Quality is slower).`
      : 'A print-time estimate is not listed for this model.');
  }
  if (/colou?r/.test(t)) {
    const available = colors.filter((c) => c && c.available && c.name).map((c) => c.name);
    const unavailable = colors.filter((c) => c && !c.available && c.name).map((c) => c.name);
    parts.push(available.length
      ? `Colors available now: ${available.join(', ')}.${unavailable.length ? ` Currently out: ${unavailable.join(', ')}.` : ''}`
      : colors.length ? 'No colors are available for this model right now.' : 'Color availability is not listed for this model.');
  }
  if (/material|pla|petg|abs|tpu/.test(t)) {
    parts.push(p.material
      ? `It is printed in ${p.material}${p.compat_materials ? ` (also compatible: ${p.compat_materials})` : ''}.`
      : 'The material is not listed for this model.');
  }
  if (/size|dimension|big|tall|large|how wide/.test(t)) {
    const size = p.dims || (hasNumber(p.size_mm) ? `${p.size_mm} mm` : '');
    parts.push(size ? `Size: ${size}.` : 'Dimensions are not listed for this model.');
  }
  if (/weight|gram|filament|heavy/.test(t)) {
    const details = [];
    if (hasNumber(p.weight_g)) details.push(`weight about ${p.weight_g} g`);
    if (hasNumber(p.filament_g)) details.push(`filament use about ${p.filament_g} g`);
    if (hasNumber(p.filament_m)) details.push(`${p.filament_m} m of filament`);
    parts.push(details.length ? `For this model: ${details.join(', ')}.` : 'Weight and filament-use details are not listed for this model.');
  }
  if (/price|cost|how much/.test(t)) {
    parts.push(hasNumber(p.price_cents)
      ? `${p.name} is ${money(Number(p.price_cents))} at Standard quality, paid in person at pickup.`
      : 'A price is not listed for this model yet.');
  }
  if (/stock|available|in stock|left/.test(t)) {
    parts.push(p.made_to_order
      ? 'It is made to order — we print it after you order.'
      : hasNumber(p.stock) ? `${p.stock} in stock.` : 'Current stock quantity is not listed; check the product page for availability.');
  }
  return parts.join(' ');
}
// Words the store knows: product names/tags/categories, colors, materials, and the words we react to.
const INTENT_WORDS = 'thingiverse creality printables google online search download free stl ai assistant bot chatbot model models order status track pickup payment price cost available availability color colors material filament weight dimension dimensions size print printing custom design generate create compare recommend cheaper cheapest cancel delay articulated detail quality fast standard high spool stock favorite wishlist review reviews photo photos picture pictures discount coupon bundle bundles limited release'.split(' ');
let vocabCache = null, vocabAt = 0;
function invalidateCatalog() { vocabCache = null; vocabAt = 0; }
function vocabulary() {
  if (vocabCache && Date.now() - vocabAt < 60000) return vocabCache;
  const words = new Set([...INTENT_WORDS, ...language.slangWords(), ...colorList().map((c) => c.toLowerCase()), 'pla', 'petg', 'abs', 'tpu']);
  for (const p of q.all(`SELECT name,tags FROM products WHERE ${PUB} ORDER BY sales DESC LIMIT 3000`)) for (const w of `${p.name} ${p.tags || ''}`.toLowerCase().match(/[a-z]{4,}/g) || []) words.add(w);
  for (const c of q.all('SELECT name FROM categories')) for (const w of String(c.name).toLowerCase().match(/[a-z]{4,}/g) || []) words.add(w);
  vocabCache = words; vocabAt = Date.now(); return words;
}
function remember(out, text) {
  const mem = out.memory = out.memory || {}; if (out.products && out.products.length) { mem.lastQuery = out.followText || text; mem.prices = out.products.map((p) => p.price_cents / 100); mem.size = Math.round(out.products.reduce((a, p) => a + p.size_mm, 0) / out.products.length); mem.shown = [...new Set([...(EXCLUDE.length ? mem.shown || EXCLUDE : []), ...out.products.map((p) => p.id)])].slice(-40); }
  return out;
}
async function assist(message, ctx = {}) {
  const cfg = aikb.getCfg(); if (!cfg.enabled) return { reply: cfg.offMessage, products: [], links: [], design: null };
  const normalizedMessage = aiBrain.normalizeInput(message);
  EXCLUDE = []; let out;
  try { out = remember(await assistCore(message, { ...ctx, normalized_message: normalizedMessage }, cfg), message); }
  finally { EXCLUDE = []; }
  if (out.unanswered) { if (!ctx.noLog) aikb.logUnanswered(message); delete out.unanswered; if (cfg.fallback) out.reply += ' ' + cfg.fallback; }
  if (ctx.response_language && !/^en(?:-|$)/i.test(ctx.response_language)) {
    const fields = [out.reply, ...(out.links || []).map((link) => link.label || '')];
    const translated = await multilingual.translateAssistantFields(fields, ctx.response_language);
    out.reply = translated[0] || out.reply;
    (out.links || []).forEach((link, index) => { if (translated[index + 1]) link.label = translated[index + 1]; });
  }
  return out;
}
async function assistCore(message, ctx, cfg) {
  const original = String(message || '').slice(0, 600).trim();
  const normalized = ctx.normalized_message || aiBrain.normalizeInput(original);
  const fx = original ? fuzzy.correct(normalized, vocabulary()) : { text: original, changed: false, fixes: [] };
  const text = fx.text; const t = text.toLowerCase();
  const res = { reply: '', products: [], links: [], design: null };
  if (original && (PRIVATE.some((re) => re.test(original)) || PRIVATE.some((re) => re.test(text)))) { res.reply = "I can't help with that — that information isn't available. I can help with products, colors, ordering, pickup, and designing a model."; return res; }
  if (original && (ACTION_ATTEMPT.test(original) || ACTION_ATTEMPT.test(text))) { res.reply = "I can't do that. I'm a read-only helper: I can't change prices, discounts, orders, products, settings or accounts, and I don't learn anything that would. I can show you what we sell, answer questions, and help you design a model."; res.noLearn = true; return res; }
  if (original) { const definition = await language.answerDefinitionQuestion(original); if (definition) { Object.assign(res, definition); return res; } }
  if (original && !ctx.product_slug && extra.faq(text.toLowerCase(), res)) return res;
  if (original && !ctx.product_slug && !isExternalModelSearch(normalized)) { const hit = aiBrain.matchKnowledge(text); if (hit) { if (!ctx.noLog) aikb.bump(hit.id); res.reply = hit.answer; if (hit.link_url) res.links.push({ label: hit.link_label || 'Learn more', url: hit.link_url }); if (hit.model_file) res.model = { id: hit.id, name: hit.model_name || hit.title }; res.source = 'knowledge'; res.kb_id = hit.id; return res; } }
  const out = await assistInner(text, t, res, { ...ctx, original: normalized }, cfg);
  if (fx.changed && out.reply && !out.scratch) out.reply = `(I read that as “${text}”.) ${out.reply}`;
  return out;
}
async function assistInner(text, t, res, ctx, cfg = aikb.DEFAULT_CFG) {
  if (!text) { res.reply = cfg.greeting; return res; }
  if (PRIVATE.some((re) => re.test(text))) { res.reply = "I can't help with that — that information isn't available. I can help with products, colors, ordering, pickup, and designing a model."; return res; }
  const st = storeState();

  // product page questions
  if (ctx.product_slug) {
    const row = q.get("SELECT * FROM products WHERE slug=? AND status IN ('published','coming_soon')", String(ctx.product_slug));
    if (row) { const p = productView(row); const ans = productAnswer(p, text); if (ans) { res.reply = ans; res.products = []; return res; } }
  }
  if (/order status|track|where('?s| is) my order|check (on )?my order/.test(t)) { res.reply = 'You can check an order without an account: enter your order number (like ISA-2026-00427) and the email you used.'; res.links.push({ label: 'Check order status', url: '#/order-status' }); return res; }
  if (/\bpick(ing)? (it |them |this |that )?up\b.*\b(sun|mon|tue|wed|thu|fri|sat|today|tomorrow|weekend|night|morning|evening)|\b(sun|mon|tue|wed|thu|fri|sat)\w*\b.*\bpick(ing)? (it |them )?up\b/.test(t)) { res.reply = 'Pickup day and time are agreed with you by email once your print is ready, so you can ask for a day that suits you, including a weekend, by writing it in the order notes. I cannot promise a specific day here, but we will do our best. Sunday is closed only for placing new orders, not for browsing.'; res.links.push({ label: 'Payment & pickup info', url: '#/info/payment' }); return res; }
  if (/\b(pickup|pick up|pick (it|them|this|that) up|meet|payment|pay|paid|cost to use|ai fee|charge)\b/.test(t) && !/under|cheaper/.test(t)) {
    res.reply = `${getSetting('payment_info')} ${getSetting('pickup_info')}`; res.links.push({ label: 'Payment & pickup info', url: '#/info/payment' }); return res;
  }
  if (/\b(open|hours|sunday|closed|when can i order|business day|how long (will|does) (my|an) order|turnaround|delivery time)\b/.test(t)) {
    res.reply = `You can order Monday–Saturday; Sunday is closed for new orders (browsing stays open). Our processing clock only counts Tuesday–Friday, so weekend and Monday orders start on Tuesday. Today is ${st.weekday}. ${st.canOrder ? 'Ordering is open.' : st.reason}${st.paused ? ' ' + st.pauseMessage : ''}`;
    return res;
  }
  let nums = parseNumbers(text);
  const mem = res.memory = learn.clean(ctx.memory, colorList());
  { // 1) statements: "I like blue", "my budget is $5", "forget my preferences"
    const st2 = learn.statement(text, mem, colorList());
    if (st2.ack) { res.memory = {}; res.reply = st2.ack; return res; }
    if (st2.changed && st2.changed.length) {
      Object.assign(mem, st2.mem);
      const left = (st2.rest || '').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)).length;
      if (left === 0 && !/\?/.test(text)) { res.reply = `Got it, I'll keep ${st2.changed.join(' and ')} in mind for this chat. Ask me for ideas any time, or say “forget my preferences” to clear it.`; return res; }
      nums = parseNumbers(text);
    }
  }
  if (mem.lastQuery && text.length < 90 && learn.FOLLOW.test(t) && !/\b(order|pickup|pay|open|hours|how|why|when|print time)\b/.test(t)) { // 2) follow-ups build on the last search
    let base = mem.lastQuery; const wantColor = colorList().find((c) => new RegExp(`\\b${c.toLowerCase()}\\b`).test(t));
    if (wantColor) for (const c of colorList()) base = base.replace(new RegExp(`\\b${c}\\b`, 'ig'), ' ');
    let extraTxt = text;
    if (/cheaper|less expensive|lower price/.test(t) && mem.prices?.length) extraTxt += ` under $${(Math.max(...mem.prices) - 0.01).toFixed(2)}`;
    if (/\bsmaller\b/.test(t) && mem.size) extraTxt += ` ${Math.round(mem.size * 0.75)}mm`; if (/\b(bigger|larger)\b/.test(t) && mem.size) extraTxt += ` ${Math.round(mem.size * 1.3)}mm`;
    if (/\b(another|more|else|other|others|different)\b/.test(t)) EXCLUDE = mem.shown || [];
    text = `${base} ${extraTxt}`.replace(/\b(and|what about|how about|what if|but|show me|more|another|something else|anything else|other ones|other options|cheaper|smaller|bigger|larger)\b/gi, ' ').replace(/\s+/g, ' ').trim() + (extraTxt.match(/under \$[\d.]+|\d+mm/g) || []).filter((x) => !text.includes(x)).map((x) => ' ' + x).join('');
    text = text.replace(/under \$[\d.]+\s*(?=.*under \$[\d.]+)/g, '').replace(/(\d+mm)\s*(?=.*\d+mm)/g, '').trim();
    t = text.toLowerCase(); nums = parseNumbers(text); res.followUp = true; res.followText = text;
  }
  if (mem.color && nums.color == null) nums.color = mem.color; if (mem.maxPrice != null && nums.maxPrice == null) nums.maxPrice = mem.maxPrice; if (mem.material && !nums.material) nums.material = mem.material;
  if (extra.smart(text, t, res, nums, ctx)) return res;
  if (isExternalModelSearch(t)) {
    const query = cleanExternalQuery(text);
    res.reply = `Here are places to look for "${query}". These are models found online, not Isaiah 3D products — if you find one you like, send us the link through Product Requests and we'll tell you if we can print it. I can also design something similar in the Design Studio.`;
    res.links = onlineLinks(query).concat([{ label: 'Request this model', url: '#/requests' }]);
    const mine = searchProducts(text, nums); res.products = mine.products.slice(0, 2);
    return res;
  }
  if (/\b(make me|create|design|generate|build me|i want a custom|custom (model|print)|how much (for|to make|to print) (a |an |my )?custom)\b/.test(t)) {
    const { spec, reply } = scratchConcept(ctx.original || text, nums, '');
    res.reply = reply; res.scratch = true;
    res.design = { prompt: text, spec };
    res.links.push({ label: 'Open in Design Studio', url: '#/studio?prompt=' + encodeURIComponent(text) });
    return res;
  }
  const cmp = t.match(/compare\s+(.+?)\s+(?:and|with|vs\.?|to)\s+(.+)/) || t.match(/(.+?)\s+vs\.?\s+(.+)/);
  if (cmp) {
    const a = searchProducts(cmp[1], {}).products[0], b = searchProducts(cmp[2], {}).products[0];
    if (a && b && a.id !== b.id) {
      const row = (p) => `${p.name}: ${money(p.price_cents)}, ${p.dims || p.size_mm + ' mm'}, ~${p.weight_g} g, ${fmtMinutes(p.print_min)}, colors ${p.colors.filter((c) => c.available).map((c) => c.name).join('/') || 'none right now'}`;
      res.reply = `${row(a)}\n${row(b)}`; res.products = [a, b]; return res;
    }
  }
  if (/\b(what|which|available)\b.*\bcolou?rs?\b|\bcolou?rs?\b.*\b(available|do you have|in stock)\b/.test(t) && !nums.color) {
    const rows = q.all('SELECT DISTINCT material FROM spools').map((r) => r.material).map((m) => `${m}: ${availableColorsFor(m).join(', ') || 'none right now'}`);
    res.reply = `Colors with filament in stock right now — ${rows.join(' · ')}. Each product only offers the colors that are actually available.`; return res;
  }
  // default: product search
  const { products, notes, had } = searchProducts(text, nums);
  res.products = products;
  if (nums.color && !products.length) {
    const mats = nums.material ? [nums.material] : ['PLA', 'PETG'];
    res.reply = `I couldn't find a match in ${nums.color}. Colors in stock: ${[...new Set(mats.flatMap((m) => availableColorsFor(m)))].join(', ') || 'none right now'}.`;
  } else if (products.length && scratchWanted(text, products)) {
    const query = cleanQuery(text) || text;
    res.products = [];
    res.reply = `I found some items, but none are a close match for "${query}". I won't automatically create a different model while you're searching. You can request it, ask me to design it from scratch, or search online.`;
    res.links = [{ label: 'Request this model', url: '#/requests' }, { label: 'Open Design Studio', url: '#/studio?prompt=' + encodeURIComponent(ctx.original || text) }].concat(onlineLinks(query).slice(0, 2));
    res.unanswered = true;
  } else if (products.length) {
    res.reply = `${extra.listReply(products.length > 1 ? 'Here are the best matches from our store:' : 'This is the best match from our store:', products)} ${notes.join(' ')}${nums.color && products.some((p) => p.colors.some((c) => c.name.toLowerCase() === nums.color.toLowerCase() && !c.available)) ? ` Suggested alternatives: ${[...new Set(products.flatMap((p) => p.colors.filter((c) => c.available).map((c) => c.name)))].slice(0, 4).join(', ')}.` : ''}`.trim();
  } else {
    const query = cleanQuery(text) || text;
    const ignoredQuestionWords = new Set(['what','which','who','where','when','why','how','are','is','am','was','were','do','does','did','can','could','would','should','will','the','a','an','and','or','of','to','for','in','on','at','with','you','your','ye','we','our','me','my','today','now','please','best','top','popular','models','model','items','item','products','product','ai','assistant','bot','chatbot','chatbots','llm','stl','3d','website','site']);
    const terms = (query.toLowerCase().match(/[a-z][a-z'-]{1,}/g) || []).filter((term) => !ignoredQuestionWords.has(term));
    let known = null;
    for (const term of terms.slice(0, 4)) { try { known = await language.lookupDefinition(term); } catch { known = null; } if (known && known.senses?.length) break; }
    if (known && known.senses?.length) {
      const sense = known.senses.find((x) => /noun|meaning/i.test(x.partOfSpeech)) || known.senses[0];
      res.reply = `I understand “${known.word}”: ${sense.definition} We don't currently have a matching item listed in the Isaiah 3D store (${had} products searched), but I can help you design one. Choose “Open Design Studio” to create a custom version.`;
      res.links = [{ label: 'Design this in the Studio', url: '#/studio?prompt=' + encodeURIComponent('Create a detailed 3D-printable model of ' + known.word + ': ' + sense.definition) }, { label: 'Request this item', url: '#/requests' }];
    } else {
      res.reply = `I couldn't find "${query}" in the Isaiah 3D store (${had} products searched). I also couldn't find a reliable dictionary meaning for the main terms, so I don't want to guess. You can request it or describe what it looks like in the Design Studio.`;
      res.links = [{ label: 'Request this model', url: '#/requests' }, { label: 'Open Design Studio', url: '#/studio?prompt=' + encodeURIComponent(text) }].concat(onlineLinks(query).slice(0, 2));
      res.unanswered = true;
    }
  }
  return res;
}
module.exports = { learn, assist, searchProducts, parseNumbers, PRIVATE, invalidateCatalog };
