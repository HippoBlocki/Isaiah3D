'use strict';
// Saved look of the site: theme (colors, sizes, background), text edits, and section layout. Undo history is kept.
const { db, q, nowIso } = require('./core');
const THEME = require('../public/theme-css.js');
db.exec(`CREATE TABLE IF NOT EXISTS site_config(k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS site_history(id INTEGER PRIMARY KEY, at TEXT, admin TEXT, label TEXT, snapshot TEXT);`);
const HEX = /^#[0-9a-fA-F]{6}$/;
const s = (v, n) => String(v ?? '').slice(0, n);
const num = (v, lo, hi) => { v = Number(v); return isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : null; };

function cleanEdits(e) {
  const out = {}; let n = 0; if (!e || typeof e !== 'object') return out;
  for (const [k, v] of Object.entries(e)) {
    if (n >= 500) break; const key = s(k, 400).trim(); if (!key || !v || typeof v !== 'object') continue; const o = {};
    if (typeof v.t === 'string' && v.t.trim() !== key) o.t = s(v.t, 400); if (HEX.test(v.c || '')) o.c = v.c.toLowerCase(); const sz = num(v.s, 50, 400); if (sz && sz !== 100) o.s = sz; if (v.h) o.h = 1; if (v.b) o.b = 1;
    if (Object.keys(o).length) { out[key] = o; n++; }
  }
  return out;
}
function cleanLayout(l) {
  const out = {}; if (!l || typeof l !== 'object') return out;
  for (const [page, v] of Object.entries(l).slice(0, 60)) {
    if (!/^[\w/:-]{0,40}$/.test(page) || !v || typeof v !== 'object') continue;
    const o = { order: (Array.isArray(v.order) ? v.order : []).slice(0, 80).map((x) => s(x, 80)).filter(Boolean), hidden: (Array.isArray(v.hidden) ? v.hidden : []).slice(0, 80).map((x) => s(x, 80)).filter(Boolean), styles: {} };
    for (const [k, st] of Object.entries(v.styles || {}).slice(0, 80)) { if (!st || typeof st !== 'object') continue; const x = {}; if (HEX.test(st.bg || '')) x.bg = st.bg.toLowerCase(); const p = num(st.pad, 0, 300); if (p !== null && p !== 100) x.pad = p; if (Object.keys(x).length) o.styles[s(k, 80)] = x; }
    if (o.order.length || o.hidden.length || Object.keys(o.styles).length) out[page] = o;
  }
  return out;
}
const read = (k, d) => { try { const r = q.get('SELECT v FROM site_config WHERE k=?', k); return r ? JSON.parse(r.v) : d; } catch { return d; } };
const write = (k, v) => q.run('INSERT INTO site_config(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, JSON.stringify(v));
function get() { return { theme: THEME.clean(read('theme', {})), edits: cleanEdits(read('edits', {})), layout: cleanLayout(read('layout', {})) }; }
function publicConfig() { const c = get(); return { ...c, css: THEME.css(c.theme) }; }
function save(body, admin, label = 'Saved changes') {
  const before = get(); q.run('INSERT INTO site_history(at,admin,label,snapshot) VALUES(?,?,?,?)', nowIso(), admin || '', label, JSON.stringify(before)); q.run('DELETE FROM site_history WHERE id NOT IN (SELECT id FROM site_history ORDER BY id DESC LIMIT 25)');
  const next = { theme: THEME.clean(body.theme), edits: cleanEdits(body.edits), layout: cleanLayout(body.layout) }; write('theme', next.theme); write('edits', next.edits); write('layout', next.layout); return next;
}
const history = () => q.all('SELECT id,at,admin,label FROM site_history ORDER BY id DESC LIMIT 25');
function restore(id, admin) { const h = q.get('SELECT snapshot FROM site_history WHERE id=?', id); if (!h) return null; return save(JSON.parse(h.snapshot), admin, 'Before restoring version ' + id); }
module.exports = { get, publicConfig, save, history, restore, cleanEdits, cleanLayout };
