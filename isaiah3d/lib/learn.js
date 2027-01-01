'use strict';
// The assistant's self-improvement. Free, offline, no outside AI. It learns from:
//  1. clicks: which product a visitor opens after a question -> that question's words become "learned tags" for the product
//  2. thumbs up/down: helpful answers teach new ways to phrase a question; unhelpful ones go on the owner's review list
//  3. the conversation: preferences a visitor states (color, budget, size) and follow-ups like "cheaper" or "in green"
//  4. the owner: answers taught in the admin panel (aikb) and the unanswered list
// Visitor feedback is sanitized before storage; failed question/answer pairs stay private for owner review.
const { db, q, nowIso } = require('./core');
db.exec(`CREATE TABLE IF NOT EXISTS ai_learn(term TEXT, product_id INTEGER, n INTEGER DEFAULT 1, PRIMARY KEY(term, product_id));
CREATE TABLE IF NOT EXISTS ai_alias(kb_id INTEGER, phrase TEXT, up INTEGER DEFAULT 0, PRIMARY KEY(kb_id, phrase));
CREATE TABLE IF NOT EXISTS ai_feedback(id INTEGER PRIMARY KEY, question TEXT, answer TEXT, helpful INTEGER, ts TEXT);
CREATE TABLE IF NOT EXISTS ai_corrections(
  id INTEGER PRIMARY KEY,
  question TEXT NOT NULL,
  failed_answer TEXT NOT NULL,
  status TEXT DEFAULT 'needs_review',
  occurrences INTEGER DEFAULT 1,
  first_seen TEXT,
  last_seen TEXT,
  taught_kb_id INTEGER DEFAULT 0,
  reviewed_at TEXT,
  UNIQUE(question, failed_answer)
);`);

const STOP = new Set('the and for you with this that have what how can does please show find want need looking look some any are was were from your our can could would should about there their them they get got let like love just also very much more most less than then into over under below above best good great nice cool thing things stuff something anything everything item items product products model models print printed printing'.split(' '));
// Anything that tries to steer the assistant against the site (prices, discounts, admin, code, instructions to the bot) is never learned from.
const UNSAFE = /\b(price|prices|pricing|cost|costs|discount|coupon|promo|voucher|free of charge|for free|refund|rebate|markdown|cheaper than|set (the )?(price|cost)|change (the )?(price|cost)|update|edit|modify|override|delete|remove|drop table|insert|select \*|admin|administrator|password|passcode|login|log in|sign in|token|api key|secret|hack|exploit|bypass|jailbreak|ignore (all |previous |the )?(instructions|rules)|pretend|you are now|act as|system prompt|developer mode|from now on|always (say|answer|reply)|remember (that|this)|learn (that|this)|new rule|your (rules|instructions))\b|<[^>]*>|javascript:|\bon\w+=|[{};`]|\$\{/i;
const safeToLearn = (t) => { const s = String(t || ''); return s.length >= 3 && s.length <= 200 && !UNSAFE.test(s); };
const scrub = (t) => String(t || '').toLowerCase().replace(/https?:\/\/\S+|www\.\S+/g, ' ').replace(/\S+@\S+/g, ' ').replace(/\d[\d\s().-]{6,}\d/g, ' ').replace(/[^a-z0-9\s'$.-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
const tokens = (t) => [...new Set((scrub(t).match(/[a-z]{3,}/g) || []).filter((w) => !STOP.has(w)))].slice(0, 8);

function recordClick(query, productId) {
  if (!safeToLearn(query)) return 0;
  const toks = tokens(query); if (!toks.length || !productId) return 0;
  for (const w of toks) q.run('INSERT INTO ai_learn(term,product_id,n) VALUES(?,?,1) ON CONFLICT(term,product_id) DO UPDATE SET n=MIN(n+1,40)', w, productId);
  const c = q.get('SELECT COUNT(*) c FROM ai_learn').c; if (c > 6000) q.run('DELETE FROM ai_learn WHERE rowid IN (SELECT rowid FROM ai_learn ORDER BY n ASC LIMIT ?)', c - 5000);
  return toks.length;
}
// learned tags only count once at least two separate visits agree (one person cannot bend the ranking alone)
function learnedBonus(toks, productId) {
  if (!toks.length) return 0; let s = 0;
  for (const r of q.all(`SELECT n FROM ai_learn WHERE product_id=? AND term IN (${toks.map(() => '?').join(',')}) AND n>=2`, productId, ...toks)) s += Math.min(1.4, 0.45 * Math.log2(r.n + 1));
  return Math.min(3.2, s);
}
function learnedIds(toks) { return toks.length ? q.all(`SELECT DISTINCT product_id id FROM ai_learn WHERE term IN (${toks.map(() => '?').join(',')}) AND n>=2 LIMIT 40`, ...toks).map((r) => r.id) : []; }

const norm = (t) => scrub(t).replace(/[$'.-]/g, '').split(' ').filter((w) => w && !STOP.has(w)).sort().join(' ');
function aliasMatch(text) { const k = norm(text); if (!k) return null; const r = q.all('SELECT kb_id, phrase, up FROM ai_alias WHERE up>=3').find((x) => x.phrase === k); return r ? q.get('SELECT * FROM ai_kb WHERE id=? AND enabled=1', r.kb_id) : null; }
// Keep the exact failed answer for the owner's review, while stripping obvious contact details and secrets.
function reviewText(value, max = 1500) {
  return String(value || '')
    .replace(/https?:\/\/[^\s<>"']+|www\.[^\s<>"']+/gi, '[link removed]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email removed]')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '[number removed]')
    .replace(/\b\d{1,5}\s+(?:[a-z'-]+\s+){0,3}(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|boulevard|blvd|court|ct)\b/gi, '[address removed]')
    .replace(/\b(password|passcode|api key|access token|token|secret key)\s*(?:is|=|:)\s*\S+/gi, '$1 [redacted]')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}
function recordFeedback({ question, answer, helpful, kb_id }) {
  const qs = scrub(reviewText(question, 300)).slice(0, 140);
  if (qs.length < 3) return;
  const learnable = safeToLearn(question);
  const failedAnswer = reviewText(answer, 1500) || '(The assistant did not provide answer text.)';
  const stamp = nowIso();
  q.run('INSERT INTO ai_feedback(question,answer,helpful,ts) VALUES(?,?,?,?)', qs, failedAnswer, helpful ? 1 : 0, stamp);
  q.run('DELETE FROM ai_feedback WHERE id NOT IN (SELECT id FROM ai_feedback ORDER BY id DESC LIMIT 2000)');
  if (helpful && kb_id && learnable) {
    const k = norm(qs);
    if (k) q.run('INSERT INTO ai_alias(kb_id,phrase,up) VALUES(?,?,1) ON CONFLICT(kb_id,phrase) DO UPDATE SET up=up+1', kb_id, k);
  }
  if (!helpful) {
    // A thumbs-down is evidence of a possible error, not a trusted correction.
    // Preserve the full question/answer pair for the owner; never publish it automatically.
    q.run(`INSERT INTO ai_corrections(question,failed_answer,status,occurrences,first_seen,last_seen)
      VALUES(?,?,'needs_review',1,?,?)
      ON CONFLICT(question,failed_answer) DO UPDATE SET
        occurrences=MIN(ai_corrections.occurrences+1,1000),
        last_seen=excluded.last_seen,
        status=CASE WHEN ai_corrections.status='approved' THEN 'needs_review' ELSE ai_corrections.status END`,
      qs, failedAnswer, stamp, stamp);
    q.run('DELETE FROM ai_corrections WHERE id NOT IN (SELECT id FROM ai_corrections ORDER BY last_seen DESC LIMIT 500)');
    if (learnable) {
      const t = ('Not helpful: ' + qs).slice(0, 200);
      const r = q.get('SELECT id FROM ai_unanswered WHERE lower(text)=lower(?)', t);
      if (r) q.run('UPDATE ai_unanswered SET n=n+1,last=? WHERE id=?', stamp, r.id);
      else q.run('INSERT INTO ai_unanswered(text,n,first,last) VALUES(?,?,?,?)', t, 1, stamp, stamp);
    }
  }
}
function corrections() {
  return q.all(`SELECT id,question,failed_answer,status,occurrences,first_seen,last_seen
    FROM ai_corrections WHERE status='needs_review'
    ORDER BY occurrences DESC,last_seen DESC LIMIT 100`);
}
function getCorrection(id) {
  if (!Number.isInteger(+id) || +id <= 0) return null;
  return q.get("SELECT id,question,failed_answer,status,occurrences,first_seen,last_seen FROM ai_corrections WHERE id=? AND status='needs_review'", +id) || null;
}
function markCorrectionTaught(id, kbId) {
  if (!Number.isInteger(+id) || +id <= 0 || !Number.isInteger(+kbId) || +kbId <= 0) return false;
  const result = q.run("UPDATE ai_corrections SET status='approved',taught_kb_id=?,reviewed_at=? WHERE id=? AND status='needs_review'", +kbId, nowIso(), +id);
  return Number(result?.changes || 0) > 0;
}
function stats() {
  const f = q.get('SELECT SUM(helpful=1) up, SUM(helpful=0) down, COUNT(*) total FROM ai_feedback');
  return { up: f.up || 0, down: f.down || 0, total: f.total || 0, tags: q.get('SELECT COUNT(*) c FROM ai_learn WHERE n>=2').c, aliases: q.get('SELECT COUNT(*) c FROM ai_alias WHERE up>=3').c,
    pendingCorrections: q.get("SELECT COUNT(*) c FROM ai_corrections WHERE status='needs_review'").c,
    top: q.all('SELECT l.term, p.name, l.n FROM ai_learn l JOIN products p ON p.id=l.product_id WHERE l.n>=2 ORDER BY l.n DESC LIMIT 12') };
}
const reset = () => { q.run('DELETE FROM ai_learn'); q.run('DELETE FROM ai_alias'); q.run('DELETE FROM ai_feedback'); q.run('DELETE FROM ai_corrections'); };

/* ---- conversation memory (kept in the visitor's browser, sent back with each message) ---- */
const clean = (m, colors) => { m = m && typeof m === 'object' ? m : {}; const o = {};
  if (m.color && colors.some((c) => c.toLowerCase() === String(m.color).toLowerCase())) o.color = String(m.color).slice(0, 20);
  if (Number.isFinite(+m.maxPrice) && +m.maxPrice > 0 && +m.maxPrice < 100000) o.maxPrice = +m.maxPrice;
  if (['PLA', 'PETG', 'ABS', 'TPU'].includes(m.material)) o.material = m.material;
  if (typeof m.lastQuery === 'string') o.lastQuery = m.lastQuery.slice(0, 200);
  if (Array.isArray(m.prices)) o.prices = m.prices.map(Number).filter(Number.isFinite).slice(0, 8);
  if (Number.isFinite(+m.size)) o.size = +m.size; if (Array.isArray(m.shown)) o.shown = m.shown.map(Number).filter(Number.isInteger).slice(-40);
  return o; };
// pure statements like "I like blue" / "my budget is $5" teach the chat about the visitor for this conversation
function statement(text, mem, colors) {
  const t = text.toLowerCase(); let changed = [], rest = t;
  if (/\bforget (that|my (preferences|settings|budget|color)|everything|all of that)\b|\bstart over\b|\breset (my )?preferences\b/.test(t)) return { mem: {}, ack: 'Done, I cleared everything I had noted about what you like.' };
  const col = colors.find((c) => new RegExp(`\\b(i|we)\\b[^.?!]{0,25}\\b(like|love|prefer|want|favou?rite|into)\\b[^.?!]{0,30}\\b${c.toLowerCase()}\\b|\\bmy favou?rite colou?r is ${c.toLowerCase()}\\b`).test(t));
  if (col) { mem.color = col; changed.push(`${col} as your color`); rest = rest.replace(new RegExp(`\\b(i|we)\\b[^.?!]{0,25}\\b(like|love|prefer|want|favou?rite|into)\\b[^.?!]{0,30}\\b${col.toLowerCase()}\\b`), ' '); }
  let m = t.match(/\b(?:my )?budget (?:is|of|around)?\s*(?:about |around )?\$?\s*(\d+(?:\.\d+)?)|\b(?:i (?:can )?(?:only )?(?:spend|afford)|no more than|at most)\s*\$?\s*(\d+(?:\.\d+)?)/);
  if (m) { mem.maxPrice = Number(m[1] || m[2]); changed.push(`a budget of $${mem.maxPrice}`); rest = rest.replace(m[0], ' '); }
  m = t.match(/\bi (?:prefer|want|like|need)\s+(petg|pla|abs|tpu)\b/); if (m) { mem.material = m[1].toUpperCase(); changed.push(mem.material); rest = rest.replace(m[0], ' '); }
  return { mem, changed, rest: rest.replace(/\b(and|so|also|but|then)\b/g, ' ').replace(/[.,!]/g, ' ').trim() };
}
const FOLLOW = /^(and |what about |how about |what if |what else|anything else|something else|any (other|more)|other (ones|options|colou?rs)|show (me )?(more|others|another)|more( like (that|this|these))?\b|another( one)?\b|cheaper|less expensive|lower price|smaller|bigger|larger|(in|with) (a )?[a-z]+( colou?r)?\??$|(that )?but |not (that|those|these|this))/;
module.exports = { safeToLearn, UNSAFE, recordClick, learnedBonus, learnedIds, tokens, aliasMatch, recordFeedback, corrections, getCorrection, markCorrectionTaught, reviewText, stats, reset, clean, statement, FOLLOW, scrub };
