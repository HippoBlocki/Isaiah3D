'use strict';
// The assistant's editable knowledge base: question/answer entries the owner writes, bot settings, and a log of
// customer questions the bot could not answer (so the owner can teach it). Everything here is PUBLIC: the bot may
// say any of it to any visitor, so entries that look like private contact details are refused.
const { db, q, nowIso } = require('./core');
const fuzzy = require('./fuzzy');

db.exec(`CREATE TABLE IF NOT EXISTS ai_kb(id INTEGER PRIMARY KEY, title TEXT, answer TEXT, keywords TEXT DEFAULT '', category TEXT DEFAULT 'general', link_label TEXT DEFAULT '', link_url TEXT DEFAULT '', model_file TEXT DEFAULT '', model_name TEXT DEFAULT '', enabled INTEGER DEFAULT 1, uses INTEGER DEFAULT 0, created TEXT, updated TEXT);
CREATE TABLE IF NOT EXISTS ai_unanswered(id INTEGER PRIMARY KEY, text TEXT UNIQUE, n INTEGER DEFAULT 1, first TEXT, last TEXT);
CREATE TABLE IF NOT EXISTS site_config(k TEXT PRIMARY KEY, v TEXT);`);
for (const col of ["model_file TEXT DEFAULT ''", "model_name TEXT DEFAULT ''"]) { try { db.exec('ALTER TABLE ai_kb ADD COLUMN ' + col); } catch { /* existing column */ } }

const CATS = ['general', 'ordering', 'printing', 'materials', 'pickup', 'custom', 'policy'];
const DEFAULT_CFG = { enabled: true, name: 'Isaiah 3D Assistant', greeting: 'Ask me anything about our models, colors, prices, ordering, or describe something you want designed.', fallback: '', offMessage: 'The assistant is resting right now. Browse the shop or send us a Product Request and we will get back to you.' };
const getCfg = () => { try { const r = q.get("SELECT v FROM site_config WHERE k='ai'"); return { ...DEFAULT_CFG, ...(r ? JSON.parse(r.v) : {}) }; } catch { return { ...DEFAULT_CFG }; } };
const str = (v, n) => String(v ?? '').trim().slice(0, n);
function saveCfg(b = {}) {
  const c = { enabled: b.enabled !== false, name: str(b.name, 40) || DEFAULT_CFG.name, greeting: str(b.greeting, 300) || DEFAULT_CFG.greeting, fallback: str(b.fallback, 300), offMessage: str(b.offMessage, 300) || DEFAULT_CFG.offMessage };
  q.run("INSERT INTO site_config(k,v) VALUES('ai',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", JSON.stringify(c)); return c;
}

const PRIVATE_LOOKING = [[/[\w.+-]+@[\w-]+\.[\w.]+/, 'an email address'], [/(\+?\d[\s().-]?){9,}/, 'a phone number'], [/\b\d{1,5}\s+\w+(\s\w+)?\s+(street|st|avenue|ave|road|rd|drive|dr|lane|ln|blvd|boulevard|court|ct)\b/i, 'a street address'], [/\b(password|passcode|api key|secret key)\b/i, 'a password or key']];
function entryFrom(b = {}) {
  const title = str(b.title, 160), answer = str(b.answer, 1500); if (!title || !answer) throw Object.assign(new Error('Both the question and the answer are needed.'), { status: 400 });
  for (const [re, what] of PRIVATE_LOOKING) if (re.test(title + ' ' + answer + ' ' + (b.keywords || ''))) throw Object.assign(new Error(`This looks like it contains ${what}. The assistant tells everything here to every visitor, so keep private details out. Use the store's public contact info instead.`), { status: 400 });
  const link = str(b.link_url, 300); if (link && !/^(#\/|\/|https:\/\/)/.test(link)) throw Object.assign(new Error('A link must start with #/ (a store page) or https://.'), { status: 400 });
  const modelFile = /^\\/uploads\\/[a-f0-9]{24}\\.stl$/i.test(b.model_file || '') ? String(b.model_file) : '';\n  return { title, answer, keywords: str(b.keywords, 300), category: CATS.includes(b.category) ? b.category : 'general', link_label: str(b.link_label, 60), link_url: link, model_file: modelFile, model_name: modelFile ? str(b.model_name, 100) : '', enabled: b.enabled === false || b.enabled === 0 ? 0 : 1 };
}
const list = () => q.all('SELECT * FROM ai_kb ORDER BY enabled DESC, uses DESC, id DESC');
function add(b) { const e = entryFrom(b); const r = q.run('INSERT INTO ai_kb(title,answer,keywords,category,link_label,link_url,model_file,model_name,enabled,created,updated) VALUES(?,?,?,?,?,?,?,?,?,?,?)', e.title, e.answer, e.keywords, e.category, e.link_label, e.link_url, e.model_file, e.model_name, e.enabled, nowIso(), nowIso()); return r.lastInsertRowid ?? q.get('SELECT MAX(id) i FROM ai_kb').i; }
function update(id, b) { const e = entryFrom(b); q.run('UPDATE ai_kb SET title=?,answer=?,keywords=?,category=?,link_label=?,link_url=?,model_file=?,model_name=?,enabled=?,updated=? WHERE id=?', e.title, e.answer, e.keywords, e.category, e.link_label, e.link_url, e.model_file, e.model_name, e.enabled, nowIso(), id); }
const remove = (id) => q.run('DELETE FROM ai_kb WHERE id=?', id);

const STOP = new Set('a an the is are was were do does did can could would should will i you we my me your our it its of to in on at for and or but with about any some what how when where why who which this that there please tell show want need get have has has be been am if so as by from up out'.split(' '));
const words = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s'-]/g, ' ').split(/\s+/).map((w) => w.replace(/^'+|'+$/g, '')).filter((w) => w && !STOP.has(w));
const near = (a, b) => { if (a === b) return true; const sa = fuzzy.stem(a), sb = fuzzy.stem(b); if (sa === sb) return true; if (a.length < 5 || b.length < 5 || a[0] !== b[0]) return false; return fuzzy.dist(sa, sb) <= (Math.max(sa.length, sb.length) >= 8 ? 2 : 1); };
function match(text) {
  const uw = [...new Set(words(text))]; if (!uw.length) return null; const t = String(text).toLowerCase(); let best = null;
  for (const e of q.all('SELECT * FROM ai_kb WHERE enabled=1')) {
    const keys = [...new Set(words(e.title + ' ' + e.keywords))]; if (!keys.length) continue;
    let matched = 0; for (const w of uw) if (keys.some((k) => near(w, k))) matched++;
    let phrase = 0; for (const p of String(e.keywords || '').split(',').map((x) => x.trim().toLowerCase()).filter((x) => x.length > 2)) if (new RegExp('(^|[^a-z0-9])' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^a-z0-9]|$)').test(t)) phrase = 4;
    const cover = matched / uw.length; const score = matched * 2 + phrase + (cover >= 0.7 ? 1 : 0);
    if ((phrase || (matched >= 2 && cover >= 0.5) || (matched >= 1 && uw.length === 1 && keys.length <= 3 && cover === 1)) && (!best || score > best.score)) best = { score, e };
  }
  return best ? best.e : null;
}
const bump = (id) => q.run('UPDATE ai_kb SET uses=uses+1 WHERE id=?', id);
function logUnanswered(text) {
  const t = str(text, 200); if (t.length < 3) return; const now = nowIso();
  const r = q.get('SELECT id FROM ai_unanswered WHERE lower(text)=lower(?)', t);
  if (r) q.run('UPDATE ai_unanswered SET n=n+1,last=? WHERE id=?', now, r.id); else { q.run('INSERT INTO ai_unanswered(text,n,first,last) VALUES(?,?,?,?)', t, 1, now, now); q.run('DELETE FROM ai_unanswered WHERE id NOT IN (SELECT id FROM ai_unanswered ORDER BY last DESC LIMIT 500)'); }
}
const unanswered = () => q.all('SELECT * FROM ai_unanswered ORDER BY n DESC, last DESC LIMIT 100');

function seed() {
  if (q.get('SELECT COUNT(*) c FROM ai_kb').c) return;
  const S = [
    ['What materials do you print with?', 'We print mostly in PLA and PETG. Each product only offers the colors we have filament for right now.', 'material, materials, filament, pla, petg, plastic', 'materials', 'See colors', '#/shop'],
    ['Can I get a refund or cancel an order?', 'You pay in person at pickup, so you only pay for a print you are happy with. If you need to cancel, contact us before printing starts and we will cancel it.', 'refund, cancel, cancellation, money back, return', 'policy', 'Cancellation policy', '#/info/cancellation'],
    ['Do you ship or do you only do pickup?', 'Orders are picked up in person at a safe public place we agree on by email. There is no online payment.', 'ship, shipping, delivery, mail, pickup, pick up', 'pickup', 'Pickup info', '#/info/pickup'],
    ['Can you print my own design?', 'Yes. Upload or describe it in the Design Studio, run the printability check, and send it as a custom order. We review it and email you if it needs changes.', 'my own design, my model, custom, upload, stl file, personalized', 'custom', 'Open the Design Studio', '#/studio'],
    ['Are the AI 3D models free?', 'Yes. Every model page and the Design Studio has a free STL download, and there is no fee for using the AI.', 'free, download, stl, ai model, models free', 'general', '', ''],
  ];
  for (const [title, answer, keywords, category, ll, lu] of S) q.run('INSERT INTO ai_kb(title,answer,keywords,category,link_label,link_url,enabled,created,updated) VALUES(?,?,?,?,?,?,1,?,?)', title, answer, keywords, category, ll, lu, nowIso(), nowIso());
}
seed();
module.exports = { getCfg, saveCfg, list, add, update, remove, match, bump, logUnanswered, unanswered, CATS, DEFAULT_CFG };
