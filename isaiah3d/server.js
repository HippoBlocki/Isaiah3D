'use strict';
function core_platform() { return require('./lib/platform').CF; }
const express = require('express');
const QRCode = require('qrcode');
const CF = core_platform();
const path = require('path');
const core = require('./lib/core');
const { q, tx, J, db, getSetting, setSetting, getNum, storeState, localDate, addDays, estimate, calcPrice, productView, logActivity, nowIso, QUALITY, crypto } = core;
const language = require('./lib/shared-vocabulary');
language.init(db, q);
const { orderMail, notifyAdmin, sendMail, BASE_URL, configured: mailConfigured, esc } = require('./lib/mail');
const { assist, invalidateCatalog } = require('./lib/assistant');
const { seedIfEmpty } = require('./lib/seed');
const { toStl } = require('./lib/stl');
const { decodeStlData } = require('./lib/model-file');
const files = core.files;
const REQUEST_UPLOAD_MAX = 300 * 1024 * 1024;
const REQUEST_UPLOAD_CHUNK = 1024 * 1024;
q.run(`CREATE TABLE IF NOT EXISTS request_uploads(id TEXT PRIMARY KEY,token_hash TEXT NOT NULL,file_name TEXT NOT NULL,total_bytes INTEGER NOT NULL,chunk_count INTEGER NOT NULL,created INTEGER NOT NULL,expires INTEGER NOT NULL)`);
q.run(`CREATE TABLE IF NOT EXISTS request_upload_chunks(upload_id TEXT NOT NULL,chunk_index INTEGER NOT NULL,bytes INTEGER NOT NULL,PRIMARY KEY(upload_id,chunk_index))`);
const autofill = require('./lib/autofill');
const aikb = require('./lib/aikb');
const siteconfig = require('./lib/siteconfig');
const render = require('./lib/render');
const photo3d = require('./lib/photo3d');

seedIfEmpty();
const compression = CF ? (() => (req, res, next) => next()) : require('compression');
const app = express();
app.disable('x-powered-by');
app.use(compression({ threshold: 1024 }));
if (process.env.TRUST_PROXY) app.set('trust proxy', 1);
app.disable('x-powered-by');
const started = Date.now();
const SECURE = BASE_URL().startsWith('https');

/* ---------- middleware ---------- */
/* CORS: lets the GitHub Pages site (a different address) talk to this server. Sign-in uses a token header, not cookies, so this is safe. */
/* ALLOWED_ORIGIN may be one address or several separated by commas; paths and trailing slashes are ignored so a slip cannot lock the site out. */
const ORIGINS = (process.env.ALLOWED_ORIGIN || '').split(',').map((o) => { try { return new URL(o.trim()).origin; } catch { return ''; } }).filter(Boolean);
app.use((req, res, next) => {
  const ip = req.headers['cf-connecting-ip']; if (ip) Object.defineProperty(req, 'ip', { value: ip }); /* real visitor address on Cloudflare (for the sign-in lockout and rate limits) */
  const og = req.headers.origin; res.set({ 'Access-Control-Allow-Origin': !ORIGINS.length ? '*' : ORIGINS.includes(og) ? og : ORIGINS[0], 'Vary': 'Origin', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Upload-Token', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', 'Access-Control-Expose-Headers': 'X-Total-Count', 'Access-Control-Max-Age': '86400' });
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "frame-ancestors 'self' https://sites.google.com https://*.google.com https://*.googleusercontent.com", /* lets a Google Sites page embed the store; other sites still cannot frame it */ 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()' });
  next();
});
const smallJson = express.json({ limit: '200kb' }), bigJson = express.json({ limit: '45mb' }), uploadChunkBody = express.raw({ type: 'application/octet-stream', limit: '1100kb' });
app.use((req, res, next) => {
  if (req.method === 'PUT' && /^\/api\/request-uploads\/[a-f0-9]{24}\/chunks\/\d+$/.test(req.path)) return uploadChunkBody(req, res, (err) => err ? res.status(400).json({ error: 'Upload chunk is invalid or too large.' }) : next());
  const parser = req.path.includes('/upload') || req.path.includes('/model-upload') || req.path.endsWith('/ai-finish') || req.path === '/api/requests' ? bigJson : smallJson;
  parser(req, res, (err) => err ? res.status(400).json({ error: 'Invalid or too large request.' }) : next());
});
app.use('/api', (req, res, next) => {
  const chunkPut = req.method === 'PUT' && /^\/request-uploads\/[a-f0-9]{24}\/chunks\/\d+$/.test(req.path);
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !chunkPut && !(req.headers['content-type'] || '').includes('application/json')) return res.status(415).json({ error: 'JSON required' });
  if (chunkPut && !(req.headers['content-type'] || '').includes('application/octet-stream')) return res.status(415).json({ error: 'Binary upload chunk required' });
  res.set('Cache-Control', 'no-store'); next();
});

const hits = new Map();
const limited = (req, res, key, max, ms) => {
  const k = `${key}:${req.ip}`; const now = Date.now(); const arr = (hits.get(k) || []).filter((t) => now - t < ms);
  if (arr.length >= max) { res.status(429).json({ error: 'Too many tries. Please wait a bit and try again.' }); return true; }
  arr.push(now); hits.set(k, arr); return false;
};
setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (!v.some((t) => now - t < 3600000)) hits.delete(k); }, 600000)?.unref?.();
const wrap = (fn) => (req, res) => { try { const r = fn(req, res); if (r && r.catch) r.catch((e) => fail(res, e)); } catch (e) { fail(res, e); } };
const fail = (res, e) => { if (e.computeJob) return res.status(501).json({ error: e.message, computeJob: e.computeJob }); if (e.status) return res.status(e.status).json({ error: e.message }); console.error(e); res.status(500).json({ error: 'Something went wrong on our side.' }); };
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const cents = (d) => Math.round(Number(d) * 100) || 0;

/* ---------- admin auth ---------- */
const PERMS = ['dashboard', 'design', 'ai', 'products', 'inventory', 'orders', 'custom', 'reviews', 'photos', 'filament', 'categories', 'discounts', 'requests', 'announcements', 'settings', 'health', 'activity', 'aiteach'];
const KDF = (pw, salt) => (CF ? crypto.pbkdf2Sync(pw, salt, 20000, 32, 'sha256') : crypto.scryptSync(pw, salt, 64)); /* lighter on Cloudflare's free CPU limit */
const hashPw = (pw) => { const salt = crypto.randomBytes(16).toString('hex'); return `${salt}:${KDF(pw, salt).toString('hex')}`; };
const checkPw = (pw, stored) => { const [salt, h] = String(stored).split(':'); if (!salt || !h) return false; const x = KDF(pw, salt); const y = Buffer.from(h, 'hex'); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const cookie = (req, n) => { const m = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(n + '=')); return m ? decodeURIComponent(m.slice(n.length + 1)) : ''; };
const bearer = (req) => { const m = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization || ''); return m ? m[1] : ''; };
function currentAdmin(req) {
  const t = cookie(req, 'i3d_admin') || bearer(req); if (!t) return null;
  const s = q.get('SELECT * FROM sessions WHERE token=? AND expires>?', sha(t), Date.now()); if (!s) return null;
  if (s.expires - Date.now() > 13 * 3600000 && s.expires - Date.now() < 330 * 86400000) q.run('UPDATE sessions SET expires=? WHERE token=?', Date.now() + 365 * 86400000, s.token); /* trusted device: slide the year forward on use */
  const a = q.get('SELECT * FROM admins WHERE id=? AND active=1', s.admin_id); return a || null;
}
const PARTNER_PERMS = ['dashboard', 'products', 'orders', 'custom', 'reviews', 'photos', 'filament', 'aiteach']; /* the only tools a partner can ever be given */
const isPartner = (a) => a.role === 'partner';
const can = (a, perm) => a.role === 'owner' || (J(a.perms).includes(perm) && (!isPartner(a) || PARTNER_PERMS.includes(perm))) || (perm === 'aiteach' && !isPartner(a) && J(a.perms).includes('ai')); /* a teacher can add answers and test the bot, nothing more */
const adminRoute = (perm, fn) => wrap((req, res) => {
  const a = currentAdmin(req); if (!a) throw bad('Please sign in.', 401);
  if (perm === 'partner') { if (!isPartner(a)) throw bad('That is only for partner accounts.', 403); }
  else if (perm === 'owner') { if (a.role !== 'owner') throw bad('You do not have permission for that.', 403); }
  else if (perm === 'bundles') { if (isPartner(a) || !can(a, 'products')) throw bad('You do not have permission for that.', 403); }
  else if (isPartner(a) ? !(perm && PARTNER_PERMS.includes(perm) && can(a, perm)) : (perm && !can(a, perm))) throw bad('You do not have permission for that.', 403);
  req.admin = a; return fn(req, res);
});
const fails = new Map();
const pruneLoginFailures = () => {
  const now = Date.now();
  for (const [key, value] of fails) {
    if ((value.until || 0) <= now && now - (value.at || 0) > 3600000) fails.delete(key);
  }
};
setInterval(pruneLoginFailures, 600000)?.unref?.();
const vend = (req) => (isPartner(req.admin) ? req.admin.id : null); /* null = sees everything (owner / staff) */
const ownP = (req, id) => { const p = q.get('SELECT * FROM products WHERE id=?', id); if (!p || (vend(req) !== null && p.vendor_id !== vend(req))) throw bad('Not found', 404); return p; };
const ownO = (req, id) => { const o = q.get('SELECT * FROM orders WHERE id=?', id); if (!o || (vend(req) !== null && o.vendor_id !== vend(req))) throw bad('Order not found', 404); return o; };
const customVendor = () => { const id = parseInt(getSetting('custom_vendor_id')) || 0; return id && q.get("SELECT 1 x FROM admins WHERE id=? AND role='partner' AND active=1 AND vacation=0", id) ? id : 0; };
function notifyPartner(id, subject, text) { const a = q.get('SELECT email FROM admins WHERE id=?', id); if (!a || !a.email) return; try { sendMail({ to: a.email, subject: `[Isaiah 3D] ${subject}`, html: `<p>${esc(text)}</p><p><a href="${BASE_URL()}/#/admin">Open your partner panel</a></p>`, text, kind: 'partner_alert' }); } catch { /* mail is best-effort */ } }

app.get('/api/admin/status', wrap((req, res) => {
  const a = currentAdmin(req);
  res.json({ needsSetup: q.get('SELECT COUNT(*) c FROM admins').c === 0, admin: a ? { id: a.id, name: a.name, email: a.email, role: a.role, codename: a.codename || '', business: a.business || '', perms: a.role === 'owner' ? PERMS : J(a.perms).filter((x) => !isPartner(a) || PARTNER_PERMS.includes(x)), unread: a.role === 'owner' ? q.get("SELECT COUNT(*) c FROM messages WHERE sender='partner' AND read=0").c : (isPartner(a) ? q.get("SELECT COUNT(*) c FROM messages WHERE partner_id=? AND sender='owner' AND read=0", a.id).c : 0) } : null, allPerms: PERMS, partnerPerms: PARTNER_PERMS });
}));
app.post('/api/admin/setup', wrap((req, res) => {
  const { name, email, password } = req.body || {};
  if (!/^\S+@\S+\.\S+$/.test(str(email))) throw bad('Enter a valid email.');
  if (str(password, 200).length < 10) throw bad('Use a password with at least 10 characters.');
  tx(() => { if (q.get('SELECT COUNT(*) c FROM admins').c) throw bad('Setup is already done.', 403); q.run("INSERT INTO admins(email,name,pass,role,perms,created) VALUES(?,?,?,'owner','[]',?)", str(email).toLowerCase(), str(name, 60) || 'Owner', hashPw(password), nowIso()); });
  if (!getSetting('admin_notify_email')) setSetting('admin_notify_email', str(email).toLowerCase());
  logActivity(str(email), 'Owner account created'); res.json({ ok: true });
}));
app.post('/api/admin/login', wrap((req, res) => {
  if (limited(req, res, 'admin-login', 20, 60000)) return;
  const email = str(req.body?.email).toLowerCase(), k = `${req.ip}|${email}`;
  if (!fails.has(k) && fails.size >= 5000) {
    pruneLoginFailures();
    if (!fails.has(k) && fails.size >= 5000) throw bad('Login is temporarily busy. Please try again in a few minutes.', 429);
  }
  const f = fails.get(k) || { n: 0, until: 0, at: Date.now() };
  if (f.until > Date.now()) throw bad('Too many failed tries. Wait 10 minutes.', 429);
  const a = q.get('SELECT * FROM admins WHERE email=? AND active=1', email);
  if (!a || !checkPw(String(req.body?.password || ''), a.pass)) {
    f.n++;
    f.at = Date.now();
    if (f.n >= 5) { f.until = Date.now() + 600000; f.n = 0; }
    fails.set(k, f);
    throw bad('Email or password is incorrect.', 401);
  }
  fails.delete(k);
  const t = crypto.randomBytes(32).toString('hex');
  const life = req.body?.shared ? 12 * 3600000 : 365 * 86400000; /* signed in once per device; tick "shared computer" for a short session */
  q.run('INSERT INTO sessions(token,admin_id,expires) VALUES(?,?,?)', sha(t), a.id, Date.now() + life);
  q.run('DELETE FROM sessions WHERE expires<?', Date.now());
  res.set('Set-Cookie', `i3d_admin=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.round(life / 1000)}${SECURE ? '; Secure' : ''}`);
  logActivity(a.email, 'Signed in'); res.json({ ok: true, token: t });
}));
app.post('/api/admin/logout', wrap((req, res) => {
  const t = cookie(req, 'i3d_admin') || bearer(req); if (t) q.run('DELETE FROM sessions WHERE token=?', sha(t));
  res.set('Set-Cookie', 'i3d_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'); res.json({ ok: true });
}));

/* ---------- public catalog ---------- */
const PUBLIC_WHERE = "status IN ('published','coming_soon')";
const pv = (rows) => rows.map((p) => productView(p));
const pvl = (rows) => rows.map((p) => productView(p, { light: true }));
const pageOf = (req, dflt = 24, max = 100) => { const limit = Math.min(max, Math.max(1, +req.query.limit || dflt)); const page = Math.max(1, +req.query.page || 1); return { limit, page, offset: (page - 1) * limit }; };
const pagesOf = (total, limit) => Math.max(1, Math.ceil(total / limit));
const brief = (v) => ({ id: v.id, slug: v.slug, name: v.name, price_cents: v.price_cents, sale_cents: v.sale_cents, sale_label: v.sale_label, badges: v.badges, availability: v.availability, colors: v.colors, images: v.images.slice(0, 1), shape: v.shape, preview: v.preview, rating: v.rating, rating_count: v.rating_count, orderable: v.orderable, print_min: v.print_min, dims: v.dims, material: v.material, category: v.category });

app.get('/api/store', wrap((req, res) => {
  const s = {}; core.PUBLIC_SETTINGS.forEach((k) => (s[k] = getSetting(k)));
  res.json({ settings: s, state: storeState(), announcements: q.all('SELECT id,text,level FROM announcements WHERE active=1 ORDER BY id DESC'), categories: q.all(`SELECT c.id,c.slug,c.name,c.description,(SELECT COUNT(*) FROM products p WHERE p.category_id=c.id AND p.${PUBLIC_WHERE}) n FROM categories c ORDER BY sort,name`), qualities: QUALITY, email_ready: mailConfigured() });
}));
app.get('/api/home', wrap((req, res) => {
  const base = (order, n = 8, where = '') => pv(q.all(`SELECT * FROM products WHERE ${PUBLIC_WHERE} ${where} ORDER BY ${order} LIMIT ${n}`)).map(brief);
  const prints = q.all('SELECT r.id,r.image,r.caption,p.name,p.slug FROM recent_prints r LEFT JOIN products p ON p.id=r.product_id ORDER BY r.id DESC LIMIT 8');
  const printing = pv(q.all("SELECT * FROM products WHERE status='published' ORDER BY featured DESC, sales DESC LIMIT 4")).map((v) => ({ name: v.name, shape: v.shape, preview: v.preview }));
  // Select a short indexed ID window, then shuffle only that small sample.
  // Avoid ORDER BY RANDOM(), which sorts the entire published catalog on every homepage request.
  const firstRecommendation = q.get("SELECT id FROM products WHERE status='published' ORDER BY id LIMIT 1");
  const lastRecommendation = q.get("SELECT id FROM products WHERE status='published' ORDER BY id DESC LIMIT 1");
  let recommendationRows = [];
  if (firstRecommendation && lastRecommendation) {
    const pivot = firstRecommendation.id + Math.floor(Math.random() * (lastRecommendation.id - firstRecommendation.id + 1));
    recommendationRows = q.all("SELECT * FROM products WHERE status='published' AND id >= ? ORDER BY id LIMIT 12", pivot);
    if (recommendationRows.length < 12) {
      recommendationRows = recommendationRows.concat(q.all("SELECT * FROM products WHERE status='published' AND id < ? ORDER BY id LIMIT ?", pivot, 12 - recommendationRows.length));
    }
    for (let i = recommendationRows.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [recommendationRows[i], recommendationRows[j]] = [recommendationRows[j], recommendationRows[i]];
    }
  }
  const rec = pv(recommendationRows).filter((v) => v.orderable).slice(0, 4).map(brief);
  res.json({ featured: base('featured DESC, sales DESC', 4, 'AND featured=1'), popular: base('sales DESC', 8), fresh: base('created DESC', 8, "AND status='published'"), coming: base('id DESC', 4, "AND status='coming_soon'"), limited: base('id DESC', 4, "AND limited=1 AND status='published'"), prints, printing, recommended: rec, bundles: bundleList() });
}));
function bundleList() {
  return q.all('SELECT * FROM bundles WHERE active=1').map((b) => {
    const prods = J(b.product_ids).map((id) => q.get(`SELECT * FROM products WHERE id=? AND status='published'`, id)).filter(Boolean).map((p) => productView(p));
    const full = prods.reduce((a, p) => a + p.price_cents, 0);
    return { id: b.id, slug: b.slug, name: b.name, description: b.description, price_cents: b.price_cents, full_cents: full, save_cents: Math.max(0, full - b.price_cents), products: prods.map(brief), orderable: prods.length > 0 && prods.length === J(b.product_ids).length && prods.every((p) => p.orderable) };
  });
}
app.get('/api/bundles', wrap((req, res) => res.json(bundleList())));
app.get('/api/products', wrap((req, res) => {
  const { category, availability, sort = 'popular', status } = req.query; const { limit, page, offset } = pageOf(req, 24, 48);
  const where = [PUBLIC_WHERE], args = []; let join = '';
  const text = str(req.query.q, 80).toLowerCase(); const toks = text.split(/[^a-z0-9]+/).filter(Boolean).slice(0, 6);
  const searchSql = (mode) => { if (!toks.length) return; if (mode === 'fts') { where.push('id IN (SELECT rowid FROM products_fts WHERE products_fts MATCH ?)'); args.push(toks.map((t) => `"${t}"*`).join(' ')); } else for (const t of toks) { where.push('(lower(name) LIKE ? OR lower(tags) LIKE ? OR lower(description) LIKE ? OR lower(shape) LIKE ?)'); args.push(...Array(4).fill(`%${t}%`)); } };
  const base = where.length, baseArgs = args.length;
  searchSql(core.FTS_ON() ? 'fts' : 'like');
  const searchWhereCount = where.length - base, searchArgsCount = args.length - baseArgs;
  if (category) { const c = q.get('SELECT id FROM categories WHERE slug=?', str(category)); where.push('category_id=?'); args.push(c ? c.id : -1); }
  if (status === 'coming_soon') where.push("status='coming_soon'"); if (status === 'limited') where.push('limited=1'); if (status === 'custom') where.push('is_custom=1');
  const pmin = Number(req.query.min), pmax = Number(req.query.max); if (pmin > 0) { where.push('price_cents>=?'); args.push(Math.round(pmin * 100)); } if (pmax > 0) { where.push('price_cents<=?'); args.push(Math.round(pmax * 100)); }
  const col = str(req.query.color, 30).toLowerCase(); if (col) { where.push('(colors LIKE ? OR (auto_colors=1 AND lower(material) IN (SELECT lower(material) FROM spools WHERE lower(color)=? AND grams>0)))'); args.push(`%"${col}"%`, col); }
  const inStock = availability === 'in_stock'; if (inStock) where.push("status='published' AND (made_to_order=1 OR stock>0 OR limited=1)");
  if (sort === 'rating') join = ' LEFT JOIN (SELECT product_id pid, AVG(rating) ra FROM reviews WHERE status=\'approved\' GROUP BY product_id) rr ON rr.pid=products.id';
  const order = { popular: 'sales DESC, id DESC', new: 'created DESC, id DESC', price_asc: 'price_cents ASC, id', price_desc: 'price_cents DESC, id', name: 'name COLLATE NOCASE ASC', rating: 'COALESCE(ra,0) DESC, id' }[sort] || 'sales DESC, id DESC';
  const run = () => {
    const W = where.join(' AND ');
    if (!inStock) { const total = q.get(`SELECT COUNT(*) c FROM products WHERE ${W}`, ...args).c; return { total, items: pvl(q.all(`SELECT products.* FROM products${join} WHERE ${W} ORDER BY ${order} LIMIT ? OFFSET ?`, ...args, limit, offset)) }; }
    // "in stock" also depends on live filament, so check the real status of candidates (bounded scan keeps it fast)
    const out = []; let seen = 0, off = 0, capped = false; const need = offset + limit;
    for (;;) { const rows = q.all(`SELECT products.* FROM products${join} WHERE ${W} ORDER BY ${order} LIMIT 300 OFFSET ?`, ...args, off); if (!rows.length) break; for (const v of pvl(rows)) if (v.orderable) out.push(v); off += rows.length; if (out.length >= need + 200 || off >= 3000) { capped = off >= 3000 && out.length < need + 200 ? false : true; break; } }
    const exact = off < 3000 && !capped; return { total: exact ? out.length : Math.max(out.length, need + 1), more: !exact, items: out.slice(offset, offset + limit) };
  };
  let r = run();
  if (!r.total && toks.length && core.FTS_ON()) {
    const filterWhere = where.slice(base + searchWhereCount);
    const filterArgs = args.slice(baseArgs + searchArgsCount);
    where.length = base; args.length = baseArgs;
    searchSql('like');
    where.push(...filterWhere); args.push(...filterArgs);
    r = run();
  }
  res.set('Cache-Control', 'no-store');
  res.json({ total: r.total, page, pages: pagesOf(r.total, limit), more: !!r.more, items: r.items.map(brief) });
}));
app.post('/api/products/by-ids', wrap((req, res) => {
  const ids = (req.body.ids || []).map(Number).filter(Boolean).slice(0, 50); if (!ids.length) return res.json([]);
  res.json(pv(q.all(`SELECT * FROM products WHERE ${PUBLIC_WHERE} AND id IN (${ids.map(() => '?').join(',')})`, ...ids)).map(brief));
}));
app.get('/api/products/:slug', wrap((req, res) => {
  const p = q.get(`SELECT * FROM products WHERE slug=? AND ${PUBLIC_WHERE}`, req.params.slug); if (!p) throw bad('Product not found', 404);
  const v = productView(p);
  const related = pv(q.all(`SELECT * FROM products WHERE ${PUBLIC_WHERE} AND id!=? AND (category_id=? OR shape=?) ORDER BY sales DESC LIMIT 4`, p.id, p.category_id || 0, p.shape)).map(brief);
  const reviews = q.all("SELECT name,rating,body,image,video,verified,created FROM reviews WHERE product_id=? AND status='approved' ORDER BY id DESC LIMIT 30", p.id);
  const printed = q.all('SELECT image,caption FROM recent_prints WHERE product_id=? ORDER BY id DESC LIMIT 8', p.id);
  res.json({ ...v, related, reviews, printed });
}));
app.get('/api/products/:slug/qr.svg', wrap(async (req, res) => {
  const p = q.get(`SELECT slug,name FROM products WHERE slug=? AND ${PUBLIC_WHERE}`, req.params.slug); if (!p) throw bad('Not found', 404);
  const svg = await QRCode.toString(`${BASE_URL()}/p/${p.slug}`, { type: 'svg', margin: 2, width: 320 });
  res.type('image/svg+xml'); if (req.query.download) res.set('Content-Disposition', `attachment; filename="${p.slug}-qr.svg"`); res.send(svg);
}));
app.post('/api/assistant/feedback', wrap((req, res) => { if (limited(req, res, 'aifb', 60, 600000)) return; const b = req.body || {}; require('./lib/learn').recordFeedback({ question: str(b.question, 200), answer: str(b.reply, 200), helpful: !!b.helpful, kb_id: Number(b.kb_id) || 0 }); res.json({ ok: true }); }));
app.post('/api/assistant/click', wrap((req, res) => { if (limited(req, res, 'aick', 120, 600000)) return; const p = q.get("SELECT id FROM products WHERE slug=? AND status IN ('published','coming_soon')", str(req.body?.slug, 120)); if (p) require('./lib/learn').recordClick(str(req.body?.query, 200), p.id); res.json({ ok: true }); }));
app.get('/api/admin/ai/learning', adminRoute('ai', (req, res) => res.json(require('./lib/learn').stats())));
app.delete('/api/admin/ai/learning', adminRoute('ai', (req, res) => { require('./lib/learn').reset(); logActivity(req.admin.email, 'AI learning data reset', ''); res.json({ ok: true }); }));
app.post('/api/assistant', wrap(async (req, res) => {
  if (limited(req, res, 'ai', 1000, 600000)) return;
  const message = str(req.body?.message, 600);
  const definition = await language.answerDefinitionQuestion(message);
  if (definition) { res.json({ ...definition, products: [], design: null }); return; }
  try { await language.loadWords(); } catch (error) { console.warn('English lexicon unavailable:', error.message); }
  if (/\b(?:make me|create|design|generate|build me|custom model|custom print)\b/i.test(message)) {
    const safety = await require('./lib/modelcreator').resolvePrompt(message);
    if (safety.blocked) throw bad('That request cannot be used to generate a 3D model. Use a clear, safe everyday-object description.', 400);
  }
  res.json(await assist(message, req.body?.context || {}));
}));
app.post('/api/assistant/model-preview/:id', wrap(async (req, res) => {
  const row = q.get('SELECT model_file FROM ai_kb WHERE id=? AND enabled=1', +req.params.id);
  const m = /^\/uploads\/([a-f0-9]{24}\.stl)$/i.exec(row?.model_file || '');
  if (!m || !files.has(m[1])) throw bad('That saved model preview is not available.', 404);
  sendPrev(res, await previewBin({ shape: 'figurine', size_mm: 80 }, req.body?.lod, m[1]));
}));

/* ---------- design studio ---------- */
function cleanSpec(b = {}) {
  return { shape: core.SHAPES[b.shape] ? b.shape : 'scratch', size_mm: Math.min(200, Math.max(10, Number(b.size_mm) || 80)), dims_mm: Array.isArray(b.dims_mm) && b.dims_mm.length === 3 && b.dims_mm.every((v) => Number(v) > 0) ? b.dims_mm.map((v) => Math.min(200, Math.max(10, Math.round(Number(v) * 10) / 10))) : undefined, detail: ['low', 'medium', 'high', 'ultra', 'master'].includes(b.detail) ? b.detail : 'high', material: core.DENS[b.material] ? b.material : 'PLA', color: str(b.color, 30), max_filament_g: Math.max(0, Math.min(2000, Number(b.max_filament_g) || 0)), articulated: !!b.articulated, quality: QUALITY[b.quality] ? b.quality : 'standard', prompt: str(b.prompt, 300) };
}
app.post('/api/design/generate', wrap(async (req, res) => {
  if (limited(req, res, 'design', 1000, 600000)) return;
  const spec = cleanSpec(req.body);
  const safety = await require('./lib/modelcreator').resolvePrompt(spec.prompt);
  if (safety.blocked) throw bad('That request cannot be used to generate a 3D model. Use a clear, safe everyday-object description.', 400);
  const e = estimate(spec); res.json({ spec: { ...spec, size_mm: e.size_mm }, estimate: e, how: e.how, gen_notes: e.gen_notes, colors: core.availableColorsFor(spec.material, e.grams + e.waste_g).map((n) => ({ name: n, hex: core.colorHex(n) })), shapes: Object.keys(core.SHAPES), materials: [...new Set(q.all('SELECT DISTINCT material FROM spools').map((r) => r.material).concat(['PLA']))], state: storeState() });
}));

/* ---------- orders ---------- */
const RELATIONS = ['Family member', 'Parent', 'Grandparent', 'Friend', "Friend's friend", 'Same school', 'Neighbor', 'Other known connection'];
const roundQ = (c) => Math.ceil(c / 25) * 25;
function consumeFor(p, qty, color, qualityKey) { return { product_id: p.id, qty, material: p.material, color, grams: (p.filament_g || 0) * qty * (QUALITY[qualityKey]?.fill || 1) }; }
function buildLines(items) {
  const lines = []; let hasCustom = false;
  for (const it of items) {
    const qty = Math.min(20, Math.max(1, parseInt(it.qty) || 1));
    if (it.design) {
      const spec = cleanSpec(it.design); const e = estimate(spec);
      if (e.verdict === 'blocked') throw bad('That custom design cannot be printed yet. Please fix the problems shown in "Can I actually print this?".');
      hasCustom = true;
      lines.push({ type: 'design', vendor_id: customVendor(), name: `Custom ${spec.shape}${spec.prompt ? ': ' + spec.prompt.slice(0, 60) : ''}`, qty, color: spec.color, quality: spec.quality, unit_cents: e.price_cents, print_min: e.minutes, grams: e.grams, spec, consume: [{ product_id: 0, qty, material: spec.material, color: spec.color, grams: (e.grams + e.waste_g) * qty }] });
    } else if (it.bundle_id) {
      const b = q.get('SELECT * FROM bundles WHERE id=? AND active=1', Number(it.bundle_id)); if (!b) throw bad('A bundle in your cart is no longer available.');
      const prods = J(b.product_ids).map((id) => q.get("SELECT * FROM products WHERE id=? AND status='published'", id)); if (prods.some((p) => !p)) throw bad(`The bundle "${b.name}" is not available right now.`);
      const consume = [];
      for (const p of prods) {
        const v = productView(p); if (!v.orderable) throw bad(`"${p.name}" in the bundle is not available right now.`);
        const c = v.colors.find((x) => x.available); if (!p.made_to_order && p.stock < qty) throw bad(`"${p.name}" in the bundle is out of stock.`);
        consume.push(consumeFor(p, qty, c ? c.name : '', 'standard'));
      }
      lines.push({ type: 'bundle', bundle_id: b.id, name: b.name, qty, color: 'Best available (we match colors)', quality: 'standard', unit_cents: b.price_cents, print_min: prods.reduce((a, p) => a + p.print_min, 0), grams: prods.reduce((a, p) => a + p.filament_g, 0), consume });
    } else {
      const p = q.get("SELECT * FROM products WHERE id=? AND status='published'", Number(it.product_id)); if (!p) throw bad('A product in your cart is no longer available.');
      const v = productView(p); if (!v.orderable) throw bad(`"${p.name}" is not available right now.`);
      const qualityKey = QUALITY[it.quality] && v.qualities.includes(it.quality) ? it.quality : 'standard';
      let color = str(it.color, 30);
      if (v.colors.length) { const c = v.colors.find((x) => x.name === color); if (!c) throw bad(`Please choose a color for "${p.name}".`); if (!c.available) throw bad(`${color} is not available for "${p.name}" right now.`); const st = core.colorStatus(p.material, color, p.filament_g * qty * (QUALITY[qualityKey].fill), p.vendor_id); if (!st.available) throw bad(`There isn't enough ${color} filament for ${qty} × "${p.name}".`); }
      if (!p.made_to_order && p.stock < qty) throw bad(`Only ${p.stock} of "${p.name}" left.`);
      lines.push({ type: 'product', vendor_id: p.vendor_id || 0, product_id: p.id, slug: p.slug, name: p.name, qty, color, quality: qualityKey, unit_cents: roundQ(p.price_cents * QUALITY[qualityKey].price), print_min: Math.round(p.print_min * (qualityKey === 'fast' ? 0.7 : qualityKey === 'high' ? 1.6 : 1)), grams: p.filament_g, consume: [consumeFor(p, qty, color, qualityKey)] });
    }
  }
  // Validate the complete cart, not each line in isolation. Customers can add
  // the same product more than once (including different colors/qualities), and
  // bundles/custom designs can consume the same stock or spool as other lines.
  const productQty = new Map();
  const filamentGrams = new Map();
  for (const line of lines) {
    for (const item of line.consume || []) {
      if (item.product_id) productQty.set(item.product_id, (productQty.get(item.product_id) || 0) + (Number(item.qty) || 0));
      if (item.color && item.material && Number(item.grams) > 0) {
        const vendorId = Number(line.vendor_id || 0);
        const key = [vendorId, String(item.material).toLowerCase(), String(item.color).toLowerCase()].join('|');
        const entry = filamentGrams.get(key) || { vendorId, material: item.material, color: item.color, grams: 0 };
        entry.grams += Number(item.grams);
        filamentGrams.set(key, entry);
      }
    }
  }
  for (const [productId, qty] of productQty) {
    const product = q.get('SELECT name,stock,made_to_order FROM products WHERE id=?', productId);
    if (product && !product.made_to_order && product.stock < qty) {
      throw bad(`Only ${product.stock} of "${product.name}" left for the entire cart.`);
    }
  }
  for (const item of filamentGrams.values()) {
    const status = core.colorStatus(item.material, item.color, item.grams, item.vendorId);
    if (status.tracked && !status.available) {
      throw bad(`There isn't enough ${item.color} filament for the entire cart.`);
    }
  }
  return { lines, hasCustom };
}
// Best of: visible sale prices (automatic) or a secret/entered code. They never stack, so a friend code can't pile on top of a sale.
function discountFor(code, allLines) {
  const lines = allLines.filter((l) => !l.vendor_id); /* discounts and sales only apply to Isaiah 3D's own items, never to a partner's */
  if (code && !lines.length) throw bad('That discount code only works on items sold by Isaiah 3D.');
  const subtotal = lines.reduce((a, l) => a + l.unit_cents * l.qty, 0); let sale = 0;
  for (const l of lines) if (l.type === 'product') { const s = core.publicSale(l.product_id, l.unit_cents); if (s) sale += s.off * l.qty; }
  let cd = null;
  if (code) {
    cd = q.get('SELECT * FROM discounts WHERE upper(code)=upper(?) AND active=1', code);
    if (!cd || !core.discountActive(cd) || (cd.max_uses && cd.uses >= cd.max_uses)) throw bad('That discount code is not valid.');
  }
  let codeCents = 0;
  if (cd) {
    const elig = lines.filter((l) => (cd.scope === 'items' ? l.type === 'product' && core.discountApplies(cd, l.product_id) : true)); const base = elig.reduce((a, l) => a + l.unit_cents * l.qty, 0);
    if (!elig.length) throw bad('That discount code does not apply to anything in your cart.');
    codeCents = core.discountOff(cd, base);
  }
  if (cd && codeCents >= sale && codeCents > 0) return { cents: Math.min(codeCents, subtotal), code: cd.code, id: cd.id, source: 'code' };
  return { cents: Math.min(sale, subtotal), code: '', source: sale ? 'sale' : '' };
}
app.post('/api/cart/price', wrap((req, res) => {
  if (limited(req, res, 'price', 60, 3600000)) return; const b = req.body || {};
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 10) return res.json({ subtotal_cents: 0, discount_cents: 0, total_cents: 0, source: '' });
  const { lines } = buildLines(b.items); const subtotal = lines.reduce((a, l) => a + l.unit_cents * l.qty, 0); const d = discountFor(str(b.discount_code, 30), lines);
  res.json({ subtotal_cents: subtotal, discount_cents: d.cents, total_cents: subtotal - d.cents, source: d.source });
}));
function adjustInventory(order, dir) { // dir -1 = take, +1 = give back
  for (const l of J(order.items)) for (const c of l.consume || []) {
    if (c.product_id) { const p = q.get('SELECT made_to_order FROM products WHERE id=?', c.product_id); if (p && !p.made_to_order) q.run('UPDATE products SET stock=MAX(0,stock+?), sales=MAX(0,sales+?) WHERE id=?', dir * c.qty, -dir * c.qty, c.product_id); else if (p) q.run('UPDATE products SET sales=MAX(0,sales+?) WHERE id=?', -dir * c.qty, c.product_id); }
    if (c.color && c.grams) {
      let rest = c.grams; const sp = q.all('SELECT * FROM spools WHERE lower(material)=lower(?) AND lower(color)=lower(?) AND vendor_id=? ORDER BY in_use DESC, grams DESC', c.material, c.color, order.vendor_id || 0);
      if (!sp.length) continue;
      if (dir > 0) q.run('UPDATE spools SET grams=grams+? WHERE id=?', rest, sp[0].id);
      else for (const s of sp) { const take = Math.min(rest, s.grams); q.run('UPDATE spools SET grams=grams-? WHERE id=?', take, s.id); rest -= take; if (rest <= 0) break; }
    }
  }
  q.run('UPDATE orders SET inventory_applied=? WHERE id=?', dir < 0 ? 1 : 0, order.id);
  core.bust();
}
function nextNumber() {
  const year = Number(localDate().slice(0, 4));
  return tx(() => { q.run('INSERT INTO counters(year,n) VALUES(?,0) ON CONFLICT(year) DO NOTHING', year); q.run('UPDATE counters SET n=n+1 WHERE year=?', year); const n = q.get('SELECT n FROM counters WHERE year=?', year).n; return `ISA-${year}-${String(n).padStart(5, '0')}`; });
}
app.post('/api/orders', wrap(async (req, res) => {
  const st = storeState(); if (!st.canOrder) throw bad(st.reason, 403);
  if (limited(req, res, 'order', 8, 3600000)) return;
  const b = req.body || {};
  const name = str(b.name, 80), email = str(b.email, 120).toLowerCase();
  if (!name) throw bad('Please enter your name.'); if (!/^\S+@\S+\.\S+$/.test(email)) throw bad('Please enter a valid email address.');
  if (!RELATIONS.includes(b.relation)) throw bad('Please tell us how you are connected to Isaiah 3D.');
  if (b.relation === 'Other known connection' && !str(b.relation_other)) throw bad('Please describe your connection.');
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > 10) throw bad('Your cart is empty.');
  for (const item of b.items) if (item && item.design) {
    const safety = await require('./lib/modelcreator').resolvePrompt(String(item.design.prompt || ''));
    if (safety.blocked) throw bad('That custom design cannot be generated.', 400);
  }
  let made = [];
  tx(() => {
    const { lines } = buildLines(b.items);
    const groups = new Map(); for (const l of lines) { const v = l.vendor_id || 0; if (!groups.has(v)) groups.set(v, []); groups.get(v).push(l); }
    const disc = discountFor(str(b.discount_code, 30), lines); /* only touches the owner's group */
    let first = '';
    for (const [vid, ls] of [...groups.entries()].sort((a, c) => a[0] - c[0])) {
      const subtotal = ls.reduce((a, l) => a + l.unit_cents * l.qty, 0); const d = vid === 0 ? disc : { cents: 0, code: '', id: 0 }; const hasC = ls.some((l) => l.type === 'design');
      const number = nextNumber(); first = first || number;
      const r = q.run(`INSERT INTO orders(number,name,email,items,subtotal_cents,discount_cents,total_cents,discount_code,delivery,relation,relation_other,school,notes,status,placed_at,placed_date,has_custom,vendor_id,group_no) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'received',?,?,?,?,?)`,
        number, name, email, JSON.stringify(ls), subtotal, d.cents, subtotal - d.cents, d.code, 'pickup', b.relation, str(b.relation_other, 100), str(b.school, 80), str(b.notes, 500), nowIso(), localDate(), hasC ? 1 : 0, vid, groups.size > 1 ? first : '');
      const o = q.get('SELECT * FROM orders WHERE id=?', r.lastInsertRowid);
      const accessCode = String(crypto.randomInt(0, 10000000000)).padStart(10, '0');
      q.run('INSERT INTO buyer_access(code_hash,order_id,vendor_id,created) VALUES(?,?,?,?)', sha(accessCode), o.id, vid, nowIso());
      for (const l of ls) if (l.type === 'design') q.run('INSERT INTO designs(order_id,prompt,spec,est,price_cents,created) VALUES(?,?,?,?,?,?)', o.id, l.spec.prompt, JSON.stringify(l.spec), JSON.stringify({ grams: l.grams, minutes: l.print_min }), l.unit_cents, nowIso());
      if (core.getSetting('inventory_rule') === 'on_order') adjustInventory(o, -1);
      made.push({ id: o.id, accessCode });
    }
    if (disc.id) q.run('UPDATE discounts SET uses=uses+1 WHERE id=?', disc.id);
  });
  const orders = made.map((entry) => ({ order: q.get('SELECT * FROM orders WHERE id=?', entry.id), accessCode: entry.accessCode })); const order = orders[0].order;
  for (const entry of orders) { const o = entry.order; orderMail('order_received', o); if (getSetting('pause_active') === '1') orderMail('vacation_notice', o); if (o.vendor_id) notifyPartner(o.vendor_id, `New order ${o.number}`, `A new order (${o.number}) from ${o.name} was just placed for your items. Open your partner panel to start it.`); }
  if (orders.length > 1) return res.json({ ...publicOrder(order, orders[0].accessCode), also: orders.slice(1).map((entry) => publicOrder(entry.order, entry.accessCode)) });
  res.json(publicOrder(order, orders[0].accessCode));
}));
function publicOrder(o, accessCode = '') {
  const rel = o.group_no ? q.all('SELECT number,status FROM orders WHERE group_no=? AND number<>? AND email=?', o.group_no, o.number, o.email) : [];
  const t = core.orderTimer(o); const est = buildQueue(o.vendor_id || 0).find((x) => x.id === o.id);
  return { related: rel, number: o.number, status: o.status, name: o.name, ...(accessCode ? { contact_code: accessCode } : {}), items: J(o.items).map((l) => ({ name: l.name, qty: l.qty, color: l.color, quality: l.quality, unit_cents: l.unit_cents })), subtotal_cents: o.subtotal_cents, discount_cents: o.discount_cents, total_cents: o.total_cents, placed_date: o.placed_date, completed_date: o.completed_date, delivery: o.delivery, notes: o.notes, cancel_request: o.cancel_request, business_days: t.days, timer_state: t.state, timer_note: t.why, estimated_date: est ? est.est_date : null, needs_approval: !!o.has_custom && ['received'].includes(o.status), can_cancel: ['received', 'approved'].includes(o.status) && !o.cancel_request };
}
function findOrder(number, email) { const o = q.get('SELECT * FROM orders WHERE upper(number)=upper(?)', str(number, 30)); return o && o.email === str(email, 120).toLowerCase() ? o : null; }
app.post('/api/orders/lookup', wrap((req, res) => {
  if (limited(req, res, 'lookup', 15, 600000)) return;
  const o = findOrder(req.body?.number, req.body?.email); if (!o) throw bad('We could not find an order with that number and email.', 404);
  res.json(publicOrder(o));
}));
app.post('/api/orders/cancel', wrap((req, res) => {
  if (limited(req, res, 'cancel', 10, 600000)) return;
  const o = findOrder(req.body?.number, req.body?.email); if (!o) throw bad('We could not find that order.', 404);
  if (!['received', 'approved'].includes(o.status)) throw bad('Printing has already started, so this order can no longer be cancelled online. Please contact us.');
  if (o.cancel_request) throw bad('A cancellation request is already on file.');
  q.run("UPDATE orders SET cancel_request='requested', cancel_reason=? WHERE id=?", str(req.body?.reason, 300), o.id);
  orderMail('cancel_received', o); notifyAdmin(`Cancellation requested: ${o.number}`, `${o.name} asked to cancel order ${o.number}.`);
  res.json({ ok: true });
}));

/* ---------- reviews / requests / suggestions ---------- */
function sniffImage(buf) { const h = buf.subarray(0, 12); if (h[0] === 0x89 && h[1] === 0x50) return 'png'; if (h[0] === 0xff && h[1] === 0xd8) return 'jpg'; if (h.subarray(0, 3).toString() === 'GIF') return 'gif'; if (h.subarray(0, 4).toString() === 'RIFF' && h.subarray(8, 12).toString() === 'WEBP') return 'webp'; return null; }
function saveUpload(b64, kind, maxBytes) {
  const buf = Buffer.from(String(b64 || '').replace(/^data:[^,]+,/, ''), 'base64'); if (!buf.length) throw bad('Empty file.'); if (buf.length > maxBytes) throw bad(`File is too large (max ${Math.round(maxBytes / 1048576)} MB).`);
  let ext = sniffImage(buf);
  if (!ext && kind !== 'image') { const s = buf.subarray(0, 12).toString('latin1'); if (buf.subarray(4, 8).toString() === 'ftyp') ext = 'mp4'; else if (buf[0] === 0x1a && buf[1] === 0x45) ext = 'webm'; else if (kind === 'any' && !/[\x00-\x08]/.test(buf.subarray(0, 200).toString('latin1')) && /^solid/i.test(s)) ext = 'stl'; else if (kind === 'any' && buf.length > 84 && buf.readUInt32LE(80) * 50 + 84 === buf.length) ext = 'stl'; }
  if (!ext) throw bad('That file type is not supported.');
  const name = `${crypto.randomBytes(12).toString('hex')}.${ext}`; files.put(name, buf); return `/uploads/${name}`;
}
app.post('/api/upload/review', wrap((req, res) => { if (limited(req, res, 'upl', 6, 3600000)) return; res.json({ url: saveUpload(req.body?.data, 'image', 4 * 1048576) }); }));
app.post('/api/reviews', wrap((req, res) => {
  if (limited(req, res, 'review', 5, 3600000)) return;
  const b = req.body || {}; const p = q.get("SELECT id FROM products WHERE slug=? AND status='published'", str(b.slug)); if (!p) throw bad('Product not found', 404);
  const rating = Math.round(Number(b.rating)); if (!(rating >= 1 && rating <= 5)) throw bad('Choose a rating from 1 to 5.');
  const body = str(b.body, 1000); if (body.length < 3) throw bad('Please write a short review.');
  const img = /^\/uploads\/[a-f0-9]{24}\.(png|jpg|gif|webp)$/.test(b.image || '') ? b.image : '';
  let verified = 0; if (b.number && b.email) { const o = findOrder(b.number, b.email); if (o && o.status === 'completed' && J(o.items).some((l) => l.product_id === p.id || (l.consume || []).some((c) => c.product_id === p.id))) verified = 1; }
  q.run('INSERT INTO reviews(product_id,name,rating,body,image,verified,status,created) VALUES(?,?,?,?,?,?,\'pending\',?)', p.id, str(b.name, 30) || 'Customer', rating, body, img, verified, nowIso());
  res.json({ ok: true, verified: !!verified });
}));
const addRequest = (kind) => wrap((req, res) => {
  if (limited(req, res, 'req', 10, 3600000)) return;
  const b = req.body || {};
  const fileData = typeof b.fileData === 'string' ? b.fileData : '';
  const fileName = str(b.fileName, 120).replace(/[\/\\]/g, '_').replace(/[\u0000-\u001f]/g, '_');
  if (fileData && kind !== 'request') throw bad('File attachments are only available for product requests.');
  if (fileData && !/\.stl$/i.test(fileName)) throw bad('Please choose an STL (.stl) file.');
  const fallbackTitle = fileData ? (fileName.replace(/\.stl$/i, '').replace(/[_-]+/g, ' ').trim() || 'Uploaded STL model') : '';
  const title = str(b.title || b.text, 100) || fallbackTitle;
  const body = str(b.body || b.text, 1000);
  if (title.length < 3) throw bad(fileData ? 'Please add a name for the uploaded model.' : 'Please describe your idea.');
  let attachment = '', attachmentName = '';
  if (fileData) {
    let contents;
    try { contents = decodeStlData(fileData); } catch (error) { throw bad(error.message || 'Please upload a valid STL file.'); }
    const storedName = crypto.randomBytes(12).toString('hex') + '.stl';
    files.put(storedName, contents); attachment = '/uploads/' + storedName; attachmentName = fileName;
  }
  try {
    q.run('INSERT INTO requests(kind,title,body,link,contact,attachment,attachment_name,created) VALUES(?,?,?,?,?,?,?,?)',
      kind, title, body, /^https?:\/\//.test(b.link || '') ? str(b.link, 300) : '', str(b.contact, 120), attachment, attachmentName, nowIso());
  } catch (error) { if (attachment) files.del(path.basename(attachment)); throw error; }
  res.json({ ok: true });
});
const uploadTokenOk = (row, token) => !!row && typeof token === 'string' && token.length === 64 && sha(token) === row.token_hash && row.expires > Date.now();
function removeRequestUpload(id, removeStored = true) {
  if (removeStored) files.del(id + '.stl');
  q.run('DELETE FROM request_upload_chunks WHERE upload_id=?', id);
  q.run('DELETE FROM request_uploads WHERE id=?', id);
}
function cleanExpiredRequestUploads() {
  for (const old of q.all('SELECT id FROM request_uploads WHERE expires<=?', Date.now())) removeRequestUpload(old.id);
}
function validateStoredStl(name, chunkCount, totalBytes) {
  if (totalBytes < 15 || totalBytes > REQUEST_UPLOAD_MAX) throw bad('The STL file must be between 1 byte and 300 MB.');
  const firstPart = files.getPart(name, 0);
  const triangles = firstPart?.length >= 84 ? firstPart.readUInt32LE(80) : 0;
  if (triangles > 0 && 84 + triangles * 50 === totalBytes) {
    for (let i = 0; i < chunkCount; i++) if (!files.getPart(name, i)) throw bad('The upload is incomplete. Please retry the missing chunk.');
    return;
  }
  let first = Buffer.alloc(0), last = Buffer.alloc(0), hasFacet = false, hasOuter = false, hasVertex = false, hasEndFacet = false, carry = '';
  for (let i = 0; i < chunkCount; i++) {
    const part = i === 0 ? firstPart : files.getPart(name, i); if (!part) throw bad('The upload is incomplete. Please retry the missing chunk.');
    if (i === 0) first = part.subarray(0, 512);
    last = part.subarray(Math.max(0, part.length - 512));
    const scan = carry + part.toString('latin1');
    hasFacet ||= /\bfacet\s+normal\b/i.test(scan); hasOuter ||= /\bouter\s+loop\b/i.test(scan);
    hasVertex ||= /\bvertex\b/i.test(scan); hasEndFacet ||= /\bendfacet\b/i.test(scan);
    carry = scan.slice(-128);
  }
  const ascii = /^\s*solid(?:\s|$)/i.test(first.toString('latin1')) && hasFacet && hasOuter && hasVertex && hasEndFacet && /\bendsolid\b/i.test(last.toString('latin1'));
  if (!ascii) throw bad('That file does not appear to be a valid STL 3D model. Please upload a valid .stl file.');
}
app.post('/api/request-uploads', wrap((req, res) => {
  if (limited(req, res, 'req-upload-start', 5, 3600000)) return;
  const b = req.body || {}, size = Number(b.size), fileName = str(b.fileName, 120).replace(/[\/\\]/g, '_').replace(/[\u0000-\u001f]/g, '_');
  if (!Number.isSafeInteger(size) || size < 1 || size > REQUEST_UPLOAD_MAX) throw bad('Choose an STL file no larger than 300 MB.');
  if (!/\.stl$/i.test(fileName)) throw bad('Please choose an STL (.stl) file.');
  const now = Date.now();
  cleanExpiredRequestUploads();
  const id = crypto.randomBytes(12).toString('hex'), token = crypto.randomBytes(32).toString('hex');
  const chunkCount = Math.ceil(size / REQUEST_UPLOAD_CHUNK);
  q.run('INSERT INTO request_uploads(id,token_hash,file_name,total_bytes,chunk_count,created,expires) VALUES(?,?,?,?,?,?,?)', id, sha(token), fileName, size, chunkCount, now, now + 6 * 3600000);
  res.json({ id, token, chunkSize: REQUEST_UPLOAD_CHUNK, chunkCount, maxBytes: REQUEST_UPLOAD_MAX });
}));
app.put('/api/request-uploads/:id/chunks/:index', wrap((req, res) => {
  const id = req.params.id, index = Number(req.params.index), row = q.get('SELECT * FROM request_uploads WHERE id=?', id);
  if (!/^[a-f0-9]{24}$/.test(id) || !Number.isInteger(index) || index < 0 || !row || row.expires <= Date.now()) throw bad('This upload session expired. Please start again.', 410);
  if (!uploadTokenOk(row, req.headers['x-upload-token'])) throw bad('Upload authorization failed.', 403);
  const expected = index === row.chunk_count - 1 ? row.total_bytes - index * REQUEST_UPLOAD_CHUNK : REQUEST_UPLOAD_CHUNK;
  if (index >= row.chunk_count || !(req.body instanceof Uint8Array) || req.body.length !== expected || req.body.length > REQUEST_UPLOAD_CHUNK) throw bad('This upload chunk has an invalid size.', 400);
  files.putPart(id + '.stl', index, req.body);
  q.run('INSERT INTO request_upload_chunks(upload_id,chunk_index,bytes) VALUES(?,?,?) ON CONFLICT(upload_id,chunk_index) DO UPDATE SET bytes=excluded.bytes', id, index, req.body.length);
  res.json({ ok: true, index });
}));
app.post('/api/request-uploads/:id/complete', wrap((req, res) => {
  if (limited(req, res, 'req', 10, 3600000)) return;
  const id = req.params.id, row = q.get('SELECT * FROM request_uploads WHERE id=?', id), b = req.body || {};
  if (!/^[a-f0-9]{24}$/.test(id) || !uploadTokenOk(row, b.token)) throw bad('This upload session expired or is invalid. Please upload the file again.', 410);
  const chunks = q.all('SELECT chunk_index,bytes FROM request_upload_chunks WHERE upload_id=? ORDER BY chunk_index', id);
  if (chunks.length !== row.chunk_count || chunks.some((x, i) => x.chunk_index !== i) || chunks.reduce((n, x) => n + x.bytes, 0) !== row.total_bytes) throw bad('The file has not finished uploading. Please retry the upload.');
  const fileName = row.file_name, title = str(b.title, 100) || fileName.replace(/\.stl$/i, '').replace(/[_-]+/g, ' ').trim() || 'Uploaded STL model';
  if (title.length < 3) throw bad('Please add a name for the uploaded model.');
  validateStoredStl(id + '.stl', row.chunk_count, row.total_bytes);
  const attachment = '/uploads/' + id + '.stl';
  try {
    q.run('INSERT INTO requests(kind,title,body,link,contact,attachment,attachment_name,created) VALUES(?,?,?,?,?,?,?,?)',
      'request', title, str(b.body, 1000), /^https?:\/\//.test(b.link || '') ? str(b.link, 300) : '', str(b.contact, 120), attachment, fileName, nowIso());
  } catch (error) { removeRequestUpload(id); throw error; }
  q.run('DELETE FROM request_upload_chunks WHERE upload_id=?', id);
  q.run('DELETE FROM request_uploads WHERE id=?', id);
  res.json({ ok: true });
}));
app.delete('/api/request-uploads/:id', wrap((req, res) => {
  const id = req.params.id, row = q.get('SELECT * FROM request_uploads WHERE id=?', id);
  if (!row) return res.json({ ok: true });
  if (!uploadTokenOk(row, req.headers['x-upload-token'])) throw bad('Upload authorization failed.', 403);
  removeRequestUpload(id); res.json({ ok: true });
}));
app.post('/api/requests', addRequest('request')); app.post('/api/suggestions', addRequest('suggestion'));

/* ---------- production queue ---------- */
const qCache = new Map();
const buildQueue = (vendor = 0) => { const c = qCache.get(vendor); if (c && Date.now() - c.t < 4000) return c.v; const v = buildQueueRaw(vendor); qCache.set(vendor, { t: Date.now(), v }); return v; };
core.memo(1, () => 0); /* keep memo registry in place */
function buildQueueRaw(vendor = 0) {
  const periods = core.pausePeriods();
  const open = q.all("SELECT id,number,items,priority,status,placed_at,placed_date,completed_date FROM orders WHERE status IN ('received','approved','printing') AND vendor_id=? ORDER BY priority DESC, placed_at ASC LIMIT 400", vendor); // schedule the next 400 jobs; further ones have no estimate yet
  const timerByDate = new Map(); const timerOf = (o) => { const k = o.placed_date; let c = timerByDate.get(k); if (!c) { c = core.orderTimer({ placed_date: k, completed_date: '', status: 'received' }, periods).color; timerByDate.set(k, c); } return c; };
  const paused = getSetting('pause_active') === '1' || getSetting('shutdown_active') === '1' && false; const hpd = getNum('hours_per_day') || 10;
  let day = localDate(), left = hpd; const alloc = {}; const out = [];
  const nextDay = (d) => { let x = d, i = 0; while ((!core.isProcessingDay(x) || x < d) && i++ < 14) x = addDays(x, 1); return x; };
  day = nextDay(day);
  for (const o of open) {
    const lines = J(o.items); const hours = Math.max(0.25, lines.reduce((a, l) => a + (l.print_min || 30) * l.qty, 0) / 60);
    const key = lines[0] ? `${(lines[0].consume?.[0]?.material || '')}|${lines[0].color}` : '';
    if (paused) { out.push({ id: o.id, number: o.number, hours, est_date: null, group: key, priority: o.priority, status: o.status, color: timerOf(o) }); continue; }
    let need = hours, finish = day, guard = 0, start = null;
    while (need > 0.001 && guard++ < 400) {
      if (day < o.placed_date) day = o.placed_date; day = nextDay(day);
      if (left <= 0.001) { day = nextDay(addDays(day, 1)); left = hpd; }
      const take = Math.min(left, need); left -= take; need -= take; finish = day; start = start || day; (alloc[day] = alloc[day] || []).push({ number: o.number, hours: +take.toFixed(1) });
    }
    out.push({ id: o.id, number: o.number, hours: +hours.toFixed(1), start_date: start, est_date: finish, group: key, priority: o.priority, status: o.status, color: timerOf(o) });
  }
  out.calendar = alloc; return out;
}
function checkRed() {
  cleanExpiredRequestUploads();
  const periods = core.pausePeriods();
  // Do not use a calendar-day cutoff here: store pauses and weekends can
  // stretch six active processing days over more than seven calendar days.
  // orderTimer is the authority for whether an order has reached red.
  const orders = q.all("SELECT * FROM orders WHERE status IN ('received','approved','printing','ready') AND red_alerted=0 ORDER BY placed_date ASC");
  for (const o of orders) {
    if (core.orderTimer(o, periods).color === 'red') {
      q.run('UPDATE orders SET red_alerted=1 WHERE id=?', o.id);
      notifyAdmin(`Order ${o.number} needs immediate attention`, `Order ${o.number} (${o.name}) has reached 6+ active Monday–Friday processing days and is approaching or past due. Please finish it or contact the customer.`);
      logActivity('system', 'Red alert sent', o.number);
    }
  }
}

/* ---------- admin: dashboard, health, settings ---------- */
app.get('/api/admin/dashboard', adminRoute('dashboard', (req, res) => {
  const V = vend(req);
  if (V !== null) {
    const periods = core.pausePeriods(); const counts = { green: 0, yellow: 0, red: 0 }; const reds = []; let openN = 0;
    for (const g of q.all("SELECT placed_date d, COUNT(*) c FROM orders WHERE vendor_id=? AND status IN ('received','approved','printing','ready') GROUP BY placed_date", V)) {
      openN += g.c; const t = core.orderTimer({ placed_date: g.d, completed_date: '', status: 'received' }, periods); counts[t.color] = (counts[t.color] || 0) + g.c;
      if (t.color === 'red') for (const o of q.all("SELECT id,number,name FROM orders WHERE vendor_id=? AND status IN ('received','approved','printing','ready') AND placed_date=? LIMIT 50", V, g.d)) reds.push({ id: o.id, number: o.number, name: o.name, days: t.days });
    }
    return res.json({ partner: true, vacation: !!req.admin.vacation, vacation_message: req.admin.vacation_message || '', state: storeState(), open_orders: openN, timer_counts: counts, red_orders: reds,
      cancel_requests: q.get("SELECT COUNT(*) c FROM orders WHERE vendor_id=? AND cancel_request='requested'", V).c, pending_designs: q.get("SELECT COUNT(*) c FROM designs d JOIN orders o ON o.id=d.order_id WHERE o.vendor_id=? AND d.status='pending'", V).c,
      pending_reviews: q.get("SELECT COUNT(*) c FROM reviews r JOIN products p ON p.id=r.product_id WHERE p.vendor_id=? AND r.status='pending'", V).c, new_requests: 0, new_suggestions: 0,
      low_stock: q.all("SELECT id,name,stock FROM products WHERE vendor_id=? AND status='published' AND made_to_order=0 AND stock<=low_stock_at ORDER BY stock LIMIT 50", V),
      low_filament: q.all('SELECT * FROM spools WHERE vendor_id=? AND grams<?', V, getNum('low_filament_g')).map((x) => ({ id: x.id, material: x.material, color: x.color, grams: Math.round(x.grams) })),
      recent: q.all('SELECT at,admin,action,detail FROM activity WHERE admin=? ORDER BY id DESC LIMIT 8', req.admin.email), unread: q.get("SELECT COUNT(*) c FROM messages WHERE partner_id=? AND sender='owner' AND read=0", V).c,
      pending_approval: q.get("SELECT COUNT(*) c FROM products WHERE vendor_id=? AND status='pending'", V).c });
  }
  const periods = core.pausePeriods(); const counts = { green: 0, yellow: 0, red: 0 }; const reds = []; let openN = 0;
  // group open orders by start date so we compute the timer once per distinct day, not once per order
  for (const g of q.all("SELECT placed_date d, COUNT(*) c FROM orders WHERE status IN ('received','approved','printing','ready') GROUP BY placed_date")) {
    openN += g.c; const t = core.orderTimer({ placed_date: g.d, completed_date: '', status: 'received' }, periods); counts[t.color] = (counts[t.color] || 0) + g.c;
    if (t.color === 'red') for (const o of q.all("SELECT id,number,name FROM orders WHERE status IN ('received','approved','printing','ready') AND placed_date=? LIMIT 50", g.d)) reds.push({ id: o.id, number: o.number, name: o.name, days: t.days });
  }
  const lowStock = q.all("SELECT id,name,stock FROM products WHERE status='published' AND made_to_order=0 AND stock IS NOT NULL AND stock<=low_stock_at ORDER BY stock LIMIT 50");
  const lowSpools = q.all('SELECT id,material,color,grams FROM spools WHERE grams<? ORDER BY grams ASC, id ASC LIMIT 50', getNum('low_filament_g'));
  res.json({
    state: storeState(), open_orders: openN, timer_counts: counts, red_orders: reds.slice(0, 50),
    cancel_requests: q.get("SELECT COUNT(*) c FROM orders WHERE cancel_request='requested'").c, pending_designs: q.get("SELECT COUNT(*) c FROM designs WHERE status='pending'").c, pending_reviews: q.get("SELECT COUNT(*) c FROM reviews WHERE status='pending'").c,
    new_requests: q.get("SELECT COUNT(*) c FROM requests WHERE kind='request' AND status='new'").c, new_suggestions: q.get("SELECT COUNT(*) c FROM requests WHERE kind='suggestion' AND status='new'").c, low_stock: lowStock, low_filament: lowSpools.map((s) => ({ id: s.id, material: s.material, color: s.color, grams: Math.round(s.grams) })),
    recent: q.all('SELECT at,admin,action,detail FROM activity ORDER BY id DESC LIMIT 8'), has_sample: q.get('SELECT COUNT(*) c FROM products WHERE is_sample=1').c > 0, partner_unread: q.get("SELECT COUNT(*) c FROM messages WHERE sender='partner' AND read=0").c, partner_pending: q.get("SELECT COUNT(*) c FROM products WHERE status='pending'").c,
  });
}));
app.get('/api/admin/health', adminRoute('health', async (req, res) => {
  const checks = []; const add = (name, level, msg) => checks.push({ name, level, message: msg });
  add('Website', 'ok', `The website is running (up ${Math.round((Date.now() - started) / 60000)} minutes).`);
  try { q.get('SELECT 1'); add('Database', 'ok', CF ? 'The database is working (managed by Cloudflare).' : `The database is working (${(require('fs').statSync(core.DB_PATH).size / 1048576).toFixed(1)} MB).`); } catch { add('Database', 'bad', 'The website cannot read its database. Contact your developer right away.'); }
  try { const r = await assist('hello'); add('AI assistant', r.reply ? 'ok' : 'warn', r.reply ? 'The assistant answers questions normally.' : 'The assistant gave an empty answer.'); } catch { add('AI assistant', 'bad', 'The assistant crashed when asked a test question.'); }
  const failed = q.get("SELECT COUNT(*) c FROM outbox WHERE status='failed' AND at>?", new Date(Date.now() - 86400000).toISOString()).c;
  if (!mailConfigured()) add('Email', 'warn', "Email sending isn't set up yet. Customer emails are being saved in the Outbox but NOT delivered. Ask your developer to add RESEND_API_KEY and MAIL_FROM.");
  else add('Email', failed ? 'warn' : 'ok', failed ? `${failed} email(s) failed in the last 24 hours. Check the Outbox.` : 'Emails are sending normally.');
  const neg = q.get('SELECT COUNT(*) c FROM spools WHERE grams<=0').c, lowS = q.get('SELECT COUNT(*) c FROM spools WHERE grams>0 AND grams<?', getNum('low_filament_g')).c;
  add('Inventory', neg ? 'warn' : lowS ? 'warn' : 'ok', neg ? `${neg} filament spool(s) are empty, so those colors are hidden from customers.` : lowS ? `${lowS} spool(s) are running low.` : 'Inventory looks healthy.');
  const red = q.all("SELECT placed_date,completed_date,status FROM orders WHERE status IN ('received','approved','printing','ready')").filter((o) => core.orderTimer(o).color === 'red').length;
  add('Orders', red ? 'warn' : 'ok', red ? `${red} order(s) are in the red zone and need attention.` : 'Orders are flowing and nothing is overdue.');
  if (CF) add('Backups', 'warn', 'Cloudflare keeps the database between restarts, but independent backups and a restore destination are not configured for this deployment.'); else { const fs = require('fs'); const bk = fs.readdirSync(path.join(core.DATA_DIR, 'backups')).filter((f) => f.endsWith('.db')).sort(); const last = bk.length ? fs.statSync(path.join(core.DATA_DIR, 'backups', bk[bk.length - 1])).mtimeMs : 0;
  add('Backups', last && Date.now() - last < 8 * 3600000 ? 'ok' : 'warn', last ? `Last automatic backup: ${Math.round((Date.now() - last) / 3600000)} hour(s) ago (${bk.length} kept).` : 'No backup has been made yet.'); }
  const s = storeState(); add('Ordering', s.canOrder ? 'ok' : 'warn', s.canOrder ? 'Customers can place orders right now.' : `New orders are off: ${s.reason}`);
  res.json({ checks, ok: checks.every((c) => c.level === 'ok'), backupSupported: !CF });
}));
app.post('/api/admin/backup', adminRoute('health', async (req, res) => {
  if (CF) throw bad('Independent backups are not configured for this Cloudflare deployment. No backup was created.', 501);
  const n = await core.runBackupAsync(); logActivity(req.admin.email, 'Manual backup', n); res.json({ ok: true, name: n });
}));
const SETTING_KEYS = ['store_name', 'tagline', 'about', 'pickup_info', 'payment_info', 'contact_note', 'tz', 'pause_message', 'shutdown_message', 'allow_orders_when_paused', 'inventory_rule', 'price_per_meter', 'price_min', 'hours_per_day', 'low_filament_g', 'admin_notify_email'];
app.get('/api/admin/settings', adminRoute('settings', (req, res) => { const o = {}; SETTING_KEYS.forEach((k) => (o[k] = getSetting(k))); res.json({ ...o, pause_active: getSetting('pause_active'), shutdown_active: getSetting('shutdown_active') }); }));
app.put('/api/admin/settings', adminRoute('settings', (req, res) => {
  const ch = [];
  for (const k of SETTING_KEYS) if (k in (req.body || {})) {
    let v = str(req.body[k], 1500);
    if (k === 'tz') { try { new Intl.DateTimeFormat('en', { timeZone: v }); } catch { throw bad('That time zone is not valid (example: America/Indianapolis).'); } }
    if (['price_per_meter', 'price_min', 'hours_per_day', 'low_filament_g'].includes(k) && !(Number(v) >= 0)) throw bad(`${k} must be a number.`);
    if (k === 'inventory_rule' && !['on_order', 'on_approval'].includes(v)) throw bad('Invalid inventory rule.');
    if (getSetting(k) !== v) { setSetting(k, v); ch.push(k); }
  }
  logActivity(req.admin.email, 'Settings changed', ch.join(', ')); res.json({ ok: true });
}));
app.post('/api/admin/pause', adminRoute('settings', (req, res) => {
  const on = !!req.body.active, today = localDate();
  if (typeof req.body.message === 'string' && req.body.message.trim()) setSetting('pause_message', str(req.body.message, 400));
  if (typeof req.body.allow_orders === 'boolean') setSetting('allow_orders_when_paused', req.body.allow_orders ? '1' : '0');
  if (on && getSetting('pause_active') !== '1') { setSetting('pause_active', '1'); q.run('INSERT INTO pauses(start_date,end_date,reason) VALUES(?,?,?)', today, '', getSetting('pause_message')); if (req.body.notify) for (const o of q.all("SELECT * FROM orders WHERE status IN ('received','approved','printing','ready')")) orderMail('vacation_notice', o); }
  if (!on && getSetting('pause_active') === '1') { setSetting('pause_active', '0'); const open = q.get("SELECT * FROM pauses WHERE end_date='' ORDER BY id DESC"); if (open) { const end = addDays(today, -1); if (end < open.start_date) q.run('DELETE FROM pauses WHERE id=?', open.id); else q.run('UPDATE pauses SET end_date=? WHERE id=?', end, open.id); } }
  logActivity(req.admin.email, on ? 'Pause mode ON' : 'Pause mode OFF'); res.json({ ok: true, state: storeState() });
}));
app.post('/api/admin/shutdown', adminRoute('settings', (req, res) => {
  const on = !!req.body.active; if (typeof req.body.message === 'string' && req.body.message.trim()) setSetting('shutdown_message', str(req.body.message, 400));
  setSetting('shutdown_active', on ? '1' : '0'); logActivity(req.admin.email, on ? 'EMERGENCY SHUTDOWN ON' : 'Emergency shutdown OFF'); res.json({ ok: true, state: storeState() });
}));
app.post('/api/admin/remove-sample', adminRoute('settings', (req, res) => {
  const ids = q.all('SELECT id FROM products WHERE is_sample=1').map((p) => p.id);
  const removed = removeProducts(ids);
  q.run("DELETE FROM announcements WHERE text LIKE 'Welcome to Isaiah 3D! The catalog%'");
  for (const b of q.all('SELECT * FROM bundles')) if (J(b.product_ids).some((id) => !q.get('SELECT id FROM products WHERE id=?', id))) q.run('DELETE FROM bundles WHERE id=?', b.id);
  logActivity(req.admin.email, 'Removed sample data', String(removed)); res.json({ ok: true, removed });
}));
app.get('/api/admin/activity', adminRoute('activity', (req, res) => res.json(q.all('SELECT * FROM activity ORDER BY id DESC LIMIT 200'))));
app.get('/api/admin/outbox', adminRoute('settings', (req, res) => res.json(q.all('SELECT id,at,to_addr,subject,kind,status,error FROM outbox ORDER BY id DESC LIMIT 100'))));
app.get('/api/admin/price-calc', adminRoute('products', (req, res) => { const g = +req.query.grams || 0, m = +req.query.minutes || 0; const mt = +req.query.meters; const one = calcPrice({ grams: g, meters: Number.isFinite(mt) && req.query.meters ? mt : undefined }); res.json({ standard: one, fast: one, high: one }); }));
app.post('/api/admin/estimate', adminRoute('products', (req, res) => { const e = estimate(cleanSpec({ ...req.body, quality: 'standard' })); res.json({ dims: e.dims.join(' × ') + ' mm', grams: e.grams, minutes: e.minutes, length_m: e.length_m, price_cents: e.price_cents }); }));

/* ---------- admin: staff ---------- */
app.get('/api/admin/staff', adminRoute('owner', (req, res) => res.json(q.all("SELECT id,email,name,role,perms,active,created FROM admins WHERE role<>'partner'").map((a) => ({ ...a, perms: J(a.perms) })))));
app.post('/api/admin/staff', adminRoute('owner', (req, res) => {
  const b = req.body || {}; if (!/^\S+@\S+\.\S+$/.test(str(b.email))) throw bad('Enter a valid email.'); if (str(b.password, 200).length < 4) throw bad('Password needs at least 4 characters.');
  if (q.get('SELECT id FROM admins WHERE email=?', str(b.email).toLowerCase())) throw bad('That email already has an account.');
  q.run("INSERT INTO admins(email,name,pass,role,perms,created) VALUES(?,?,?,'staff',?,?)", str(b.email).toLowerCase(), str(b.name, 60), hashPw(b.password), JSON.stringify((b.perms || []).filter((p) => PERMS.includes(p))), nowIso());
  logActivity(req.admin.email, 'Staff account created', b.email); res.json({ ok: true });
}));

app.get('/api/admin/category-choices', adminRoute('products', (req, res) => res.json(q.all('SELECT * FROM categories ORDER BY sort,name'))));
/* ---------- partners: separate mini-admins with their own items, orders, filament and a private line to the owner ---------- */
const partnerRow = (a) => ({ id: a.id, name: a.name, codename: a.codename, business: a.business, email: a.email, perms: J(a.perms).filter((x) => PARTNER_PERMS.includes(x)), active: !!a.active, auto_publish: !!a.auto_publish, vacation: !!a.vacation, vacation_message: a.vacation_message || '', created: a.created,
  products: q.get('SELECT COUNT(*) c FROM products WHERE vendor_id=?', a.id).c, pending: q.get("SELECT COUNT(*) c FROM products WHERE vendor_id=? AND status='pending'", a.id).c, open_orders: q.get("SELECT COUNT(*) c FROM orders WHERE vendor_id=? AND status IN ('received','approved','printing','ready')", a.id).c,
  unread: q.get("SELECT COUNT(*) c FROM messages WHERE partner_id=? AND sender='partner' AND read=0", a.id).c, gets_custom: customVendor() === a.id });
const codeClean = (v) => str(v, 40).replace(/[<>]/g, '').trim();
app.get('/api/admin/partners', adminRoute('owner', (req, res) => res.json({ partners: q.all("SELECT * FROM admins WHERE role='partner' ORDER BY id").map(partnerRow), partnerPerms: PARTNER_PERMS, custom_vendor_id: customVendor() })));
app.post('/api/admin/partners', adminRoute('owner', (req, res) => {
  const b = req.body || {}; const email = str(b.email).toLowerCase(); if (!/^\S+@\S+\.\S+$/.test(email)) throw bad('Enter a valid email.'); if (str(b.password, 200).length < 4) throw bad('Password needs at least 4 characters.');
  if (!str(b.name, 60)) throw bad("Enter the partner's name."); const code = codeClean(b.codename); if (!code) throw bad('Give this partner a secret name so you can tell them apart (only you and they will see it).');
  if (q.get('SELECT id FROM admins WHERE email=?', email)) throw bad('That email already has an account.'); if (q.get('SELECT id FROM admins WHERE lower(codename)=lower(?)', code)) throw bad('That secret name is already used.');
  const r = q.run("INSERT INTO admins(email,name,pass,role,perms,created,codename,business,auto_publish) VALUES(?,?,?,'partner',?,?,?,?,?)", email, str(b.name, 60), hashPw(b.password), JSON.stringify((b.perms || ['dashboard', 'products', 'orders', 'filament']).filter((x) => PARTNER_PERMS.includes(x))), nowIso(), code, str(b.business, 80), b.auto_publish === false ? 0 : 1);
  logActivity(req.admin.email, 'Partner account created', code); res.json({ ok: true, id: r.lastInsertRowid });
}));
app.put('/api/admin/partners/:id', adminRoute('owner', (req, res) => {
  const a = q.get("SELECT * FROM admins WHERE id=? AND role='partner'", +req.params.id); if (!a) throw bad('Not found', 404); const b = req.body || {};
  const code = b.codename !== undefined ? codeClean(b.codename) : a.codename; if (!code) throw bad('A secret name is required.'); if (q.get('SELECT id FROM admins WHERE lower(codename)=lower(?) AND id<>?', code, a.id)) throw bad('That secret name is already used.');
  const active = b.active === false ? 0 : 1;
  q.run('UPDATE admins SET name=?,codename=?,business=?,perms=?,active=?,auto_publish=?,vacation=?,vacation_message=? WHERE id=?', str(b.name, 60) || a.name, code, b.business !== undefined ? str(b.business, 80) : a.business, JSON.stringify((b.perms || J(a.perms)).filter((x) => PARTNER_PERMS.includes(x))), active, b.auto_publish === undefined ? a.auto_publish : (b.auto_publish ? 1 : 0), b.vacation === undefined ? (a.vacation || 0) : (b.vacation ? 1 : 0), b.vacation_message === undefined ? (a.vacation_message || '') : str(b.vacation_message, 240), a.id);
  if (!active) { q.run("UPDATE products SET status='hidden' WHERE vendor_id=? AND status='published'", a.id); q.run('DELETE FROM sessions WHERE admin_id=?', a.id); }
  // Refresh public product/catalog caches whenever publisher availability changes.
  if (b.vacation !== undefined || b.active !== undefined) { core.bust(); invalidateCatalog(); }
  if (b.password) { if (String(b.password).length < 4) throw bad('Password needs at least 4 characters.'); q.run('UPDATE admins SET pass=? WHERE id=?', hashPw(b.password), a.id); q.run('DELETE FROM sessions WHERE admin_id=?', a.id); }
  if (!active && customVendor() === 0 && +getSetting('custom_vendor_id') === a.id) setSetting('custom_vendor_id', '0');
  logActivity(req.admin.email, 'Partner updated', code); res.json({ ok: true });
}));
/* where new custom designs go: the owner (0) or one partner */
app.post('/api/admin/partner/vacation', adminRoute('partner', (req, res) => {
  const on = !!req.body?.active; const message = str(req.body?.message, 240);
  q.run('UPDATE admins SET vacation=?,vacation_message=? WHERE id=?', on ? 1 : 0, message, req.admin.id);
  core.bust(); invalidateCatalog();
  logActivity(req.admin.email, on ? 'Vacation mode ON' : 'Vacation mode OFF', req.admin.codename || req.admin.name);
  res.json({ ok: true, vacation: on, message });
}));
app.put('/api/admin/custom-routing', adminRoute('owner', (req, res) => {
  const id = parseInt(req.body?.vendor_id) || 0; if (id && !q.get("SELECT 1 x FROM admins WHERE id=? AND role='partner' AND active=1 AND vacation=0", id)) throw bad('Pick an active partner who is not on vacation.');
  setSetting('custom_vendor_id', String(id)); logActivity(req.admin.email, 'Custom-order routing changed', id ? core.makerName(id) : 'Owner'); res.json({ ok: true, custom_vendor_id: id });
}));
/* move any single order (custom or not) to a partner, or back to the owner */
app.put('/api/admin/orders/:id/assign', adminRoute('owner', (req, res) => {
  const o = q.get('SELECT * FROM orders WHERE id=?', +req.params.id); if (!o) throw bad('Order not found', 404); const id = parseInt(req.body?.vendor_id) || 0;
  if (id && !q.get("SELECT 1 x FROM admins WHERE id=? AND role='partner' AND active=1", id)) throw bad('Pick an active partner.');
  tx(() => { const applied = o.inventory_applied; if (applied) adjustInventory(o, +1); q.run('UPDATE orders SET vendor_id=? WHERE id=?', id, o.id); if (applied) adjustInventory({ ...o, vendor_id: id }, -1); });
  if (id) notifyPartner(id, `Order ${o.number} was sent to you`, `The owner moved order ${o.number} (${o.name}) to you.`);
  logActivity(req.admin.email, 'Order reassigned', `${o.number} -> ${id ? core.makerName(id) : 'Owner'}`); res.json({ ok: true });
}));
/* everything partners are selling, grouped by secret name (owner only) */
app.post('/api/admin/products/:id/approve', adminRoute('owner', (req, res) => { const p = q.get('SELECT * FROM products WHERE id=?', +req.params.id); if (!p) throw bad('Not found', 404); q.run("UPDATE products SET status='published', updated=? WHERE id=?", nowIso(), p.id); core.bust(); logActivity(req.admin.email, 'Partner item approved', p.name); res.json({ ok: true }); }));
app.get('/api/admin/partner-items', adminRoute('owner', (req, res) => {
  const rows = q.all('SELECT * FROM products WHERE vendor_id<>0 ORDER BY vendor_id, id DESC LIMIT 1000').map((p) => productView(p, { admin: true }));
  res.json({ partners: q.all("SELECT id,codename,name,business,active FROM admins WHERE role='partner' ORDER BY id").map((a) => ({ id: a.id, codename: a.codename, name: a.name, business: a.business, active: !!a.active, items: rows.filter((r) => r.vendor_id === a.id) })) });
}));
/* private messages between the owner and each partner */
app.get('/api/admin/messages', adminRoute('partner', (req, res) => { q.run("UPDATE messages SET read=1 WHERE partner_id=? AND sender='owner'", req.admin.id); res.json(q.all('SELECT id,sender,body,at FROM messages WHERE partner_id=? ORDER BY id DESC LIMIT 200', req.admin.id).reverse()); }));
app.post('/api/admin/messages', adminRoute('partner', (req, res) => {
  if (limited(req, res, 'msg' + req.admin.id, 40, 3600000)) return; const body = str(req.body?.body, 2000).trim(); if (!body) throw bad('Type a message first.');
  q.run("INSERT INTO messages(partner_id,sender,body,at,read) VALUES(?,'partner',?,?,0)", req.admin.id, body, nowIso()); notifyAdmin(`Message from ${req.admin.codename || req.admin.name}`, body.slice(0, 300)); res.json({ ok: true });
}));
app.get('/api/admin/partners/:id/messages', adminRoute('owner', (req, res) => { const id = +req.params.id; q.run("UPDATE messages SET read=1 WHERE partner_id=? AND sender='partner'", id); res.json(q.all('SELECT id,sender,body,at FROM messages WHERE partner_id=? ORDER BY id DESC LIMIT 200', id).reverse()); }));
app.post('/api/admin/partners/:id/messages', adminRoute('owner', (req, res) => {
  const a = q.get("SELECT * FROM admins WHERE id=? AND role='partner'", +req.params.id); if (!a) throw bad('Not found', 404); const body = str(req.body?.body, 2000).trim(); if (!body) throw bad('Type a message first.');
  q.run("INSERT INTO messages(partner_id,sender,body,at,read) VALUES(?,'owner',?,?,0)", a.id, body, nowIso()); notifyPartner(a.id, 'New message from the owner', body.slice(0, 300)); res.json({ ok: true });
}));

/* Buyer contact codes: one private conversation per seller group in an order. */
function buyerAccess(code) {
  const clean = str(code, 20);
  if (!/^\d{10}$/.test(clean)) return null;
  return q.get('SELECT ba.*,o.number,o.name,o.email,o.items,o.status FROM buyer_access ba JOIN orders o ON o.id=ba.order_id WHERE ba.code_hash=?', sha(clean));
}
app.post('/api/customer/access', wrap((req, res) => {
  if (limited(req, res, 'buyer-access', 12, 600000)) return;
  const a = buyerAccess(req.body?.code); if (!a) throw bad('That buyer code is not valid. Check the 10 digits on your order confirmation.', 404);
  q.run("UPDATE buyer_messages SET read=1 WHERE access_id=? AND sender='seller'", a.id);
  const seller = a.vendor_id ? q.get('SELECT codename,business,name FROM admins WHERE id=?', a.vendor_id) : null;
  res.json({ order: { number: a.number, name: a.name, status: a.status, items: J(a.items).map((l) => ({ name:l.name, qty:l.qty, color:l.color, quality:l.quality })) }, seller: seller ? (seller.business || seller.codename || seller.name) : 'Isaiah 3D', messages: q.all('SELECT id,sender,body,at FROM buyer_messages WHERE access_id=? ORDER BY id LIMIT 200', a.id) });
}));
app.post('/api/customer/messages', wrap((req, res) => {
  if (limited(req, res, 'buyer-message', 30, 3600000)) return;
  const a = buyerAccess(req.body?.code); if (!a) throw bad('That buyer code is not valid.', 404);
  const body = str(req.body?.body, 1500); if (!body) throw bad('Write a message first.');
  q.run("INSERT INTO buyer_messages(access_id,sender,body,at,read) VALUES(?,'buyer',?,?,0)", a.id, body, nowIso());
  if (a.vendor_id) notifyPartner(a.vendor_id, 'New customer message', 'A buyer sent a message about order ' + a.number + '. Open Messages in your partner panel.');
  else notifyAdmin('New customer message', 'A buyer sent a message about order ' + a.number + '. Open Messages in your admin panel.');
  res.json({ ok:true });
}));
app.get('/api/admin/customer-threads', adminRoute('orders', (req, res) => {
  const vendor = vend(req) ?? 0;
  res.json(q.all("SELECT ba.id,ba.order_id,o.number,o.name,MAX(bm.at) last_at,SUM(CASE WHEN bm.sender='buyer' AND bm.read=0 THEN 1 ELSE 0 END) unread FROM buyer_access ba JOIN orders o ON o.id=ba.order_id LEFT JOIN buyer_messages bm ON bm.access_id=ba.id WHERE ba.vendor_id=? GROUP BY ba.id ORDER BY COALESCE(MAX(bm.at),ba.created) DESC LIMIT 100", vendor));
}));
app.get('/api/admin/customer-threads/:id', adminRoute('orders', (req, res) => {
  const vendor = vend(req) ?? 0, id = +req.params.id;
  const a = q.get('SELECT * FROM buyer_access WHERE id=? AND vendor_id=?', id, vendor); if (!a) throw bad('Conversation not found.',404);
  q.run("UPDATE buyer_messages SET read=1 WHERE access_id=? AND sender='buyer'", id);
  res.json(q.all('SELECT id,sender,body,at FROM buyer_messages WHERE access_id=? ORDER BY id LIMIT 200', id));
}));
app.post('/api/admin/customer-threads/:id', adminRoute('orders', (req, res) => {
  const vendor = vend(req) ?? 0, id = +req.params.id, body = str(req.body?.body,1500);
  const a = q.get('SELECT * FROM buyer_access WHERE id=? AND vendor_id=?', id, vendor); if (!a) throw bad('Conversation not found.',404);
  if (!body) throw bad('Write a message first.');
  q.run("INSERT INTO buyer_messages(access_id,sender,body,at,read) VALUES(?,'seller',?,?,0)",id,body,nowIso());
  res.json({ok:true});
}));

/* ---------- worker codes: the owner makes a code + picks access; typing it on the site opens a worker sign-up ---------- */
const codeOk = (c) => /^\d{6,12}$/.test(String(c || ''));
function liveCode(c) { return codeOk(c) ? q.get('SELECT * FROM worker_codes WHERE code=? AND uses_left>0 AND (expires=0 OR expires>?)', String(c), Date.now()) : null; }
app.post('/api/worker/check', wrap((req, res) => {
  if (limited(req, res, 'wchk', 25, 600000)) return; const w = liveCode(req.body?.code); if (!w) return res.json({ ok: false }); res.json({ ok: true, label: w.label });
}));
app.post('/api/worker/join', wrap((req, res) => {
  if (limited(req, res, 'wjoin', 10, 3600000)) return; const b = req.body || {}; const w = liveCode(b.code); if (!w) throw bad('That code is not valid any more. Ask the owner for a new one.', 403);
  const email = str(b.email).toLowerCase(); if (!/^\S+@\S+\.\S+$/.test(email)) throw bad('Enter a valid email.'); if (str(b.password, 200).length < 4) throw bad('Use a password with at least 4 characters.'); if (!str(b.name, 60)) throw bad('Please type your name.');
  if (q.get('SELECT id FROM admins WHERE email=?', email)) throw bad('That email already has an account.');
  let id; tx(() => { const r = q.run("UPDATE worker_codes SET uses_left=uses_left-1 WHERE id=? AND uses_left>0", w.id); if (!r.changes) throw bad('That code was just used up.', 403); id = q.run("INSERT INTO admins(email,name,pass,role,perms,created) VALUES(?,?,?,'staff',?,?)", email, str(b.name, 60), hashPw(b.password), w.perms, nowIso()).lastInsertRowid; });
  const t = crypto.randomBytes(32).toString('hex'); const life = b.shared ? 12 * 3600000 : 365 * 86400000; q.run('INSERT INTO sessions(token,admin_id,expires) VALUES(?,?,?)', sha(t), Number(id), Date.now() + life);
  res.set('Set-Cookie', `i3d_admin=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.round(life / 1000)}${SECURE ? '; Secure' : ''}`);
  logActivity(email, 'Worker account created from a code', w.label || ''); res.json({ ok: true, token: t });
}));
app.get('/api/admin/worker-codes', adminRoute('owner', (req, res) => res.json(q.all('SELECT * FROM worker_codes ORDER BY id DESC').map((w) => ({ ...w, perms: J(w.perms) })))));
app.post('/api/admin/worker-codes', adminRoute('owner', (req, res) => {
  const b = req.body || {}; let code = String(b.code || '').trim(); if (!code) code = String(crypto.randomInt(10000000, 99999999));
  if (!codeOk(code)) throw bad('A code must be 6 to 12 digits (numbers only), so it can be typed on the site.'); if (['00004221', '11114221'].includes(code)) throw bad('Pick a different code.');
  if (q.get('SELECT id FROM worker_codes WHERE code=?', code)) throw bad('That code already exists. Pick another.');
  const uses = Math.max(1, Math.min(50, parseInt(b.uses) || 1)); const days = Math.max(0, Math.min(365, parseInt(b.days) || 0));
  q.run('INSERT INTO worker_codes(code,label,perms,uses_left,expires,created) VALUES(?,?,?,?,?,?)', code, str(b.label, 60), JSON.stringify((b.perms || []).filter((p) => PERMS.includes(p))), uses, days ? Date.now() + days * 86400000 : 0, nowIso());
  logActivity(req.admin.email, 'Worker code created', str(b.label, 60)); res.json({ ok: true, code });
}));
app.delete('/api/admin/worker-codes/:id', adminRoute('owner', (req, res) => { q.run('DELETE FROM worker_codes WHERE id=?', +req.params.id); res.json({ ok: true }); }));

app.put('/api/admin/staff/:id', adminRoute('owner', (req, res) => {
  const a = q.get('SELECT * FROM admins WHERE id=?', +req.params.id); if (!a) throw bad('Not found', 404); if (a.role === 'owner' && a.id !== req.admin.id) throw bad('The owner account cannot be edited by others.', 403); if (a.role === 'partner') throw bad('Partners are managed in the Partners section.', 400);
  const b = req.body || {}; if (a.role !== 'owner') q.run('UPDATE admins SET perms=?, active=?, name=? WHERE id=?', JSON.stringify((b.perms || J(a.perms)).filter((p) => PERMS.includes(p))), b.active === false ? 0 : 1, str(b.name, 60) || a.name, a.id);
  if (b.password) { if (String(b.password).length < 4) throw bad('Password needs at least 4 characters.'); q.run('UPDATE admins SET pass=? WHERE id=?', hashPw(b.password), a.id); q.run('DELETE FROM sessions WHERE admin_id=?', a.id); }
  logActivity(req.admin.email, 'Staff updated', a.email); res.json({ ok: true });
}));

/* ---------- admin: products ---------- */
app.get('/api/admin/products', adminRoute('products', (req, res) => {
  const { limit, offset } = pageOf(req, 60, 200); const text = str(req.query.q, 80).toLowerCase(); const where = [], args = [];
  for (const t of text.split(/\s+/).filter(Boolean).slice(0, 5)) { where.push('(lower(name) LIKE ? OR lower(tags) LIKE ? OR lower(slug) LIKE ?)'); args.push(`%${t}%`, `%${t}%`, `%${t}%`); }
  if (req.query.status) { where.push('status=?'); args.push(str(req.query.status, 20)); }
  if (vend(req) !== null) { where.push('vendor_id=?'); args.push(vend(req)); } else if (req.query.vendor !== undefined && req.query.vendor !== '') { where.push('vendor_id=?'); args.push(parseInt(req.query.vendor) || 0); }
  const W = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = q.get(`SELECT COUNT(*) c FROM products ${W}`, ...args).c;
  res.set('X-Total-Count', String(total)); res.set('Access-Control-Expose-Headers', 'X-Total-Count');
  res.json(q.all(`SELECT * FROM products ${W} ORDER BY id DESC LIMIT ? OFFSET ?`, ...args, limit, offset).map((p) => productView(p, { admin: true })));
}));
function writeProduct(b, id, who = {}) {
  const cur = id ? q.get('SELECT * FROM products WHERE id=?', id) : null; if (id && !cur) throw bad('Not found', 404);
  const name = str(b.name, 80) || cur?.name; if (!name) throw bad('Product name is required.');
  const shape = core.SHAPES[b.shape] ? b.shape : /^scratch:./.test(b.shape || '') ? String(b.shape).slice(0, 320) : cur?.shape || core.shapeFromText(name + ' ' + (b.tags || ''));
  const material = core.DENS[b.material] ? b.material : cur?.material || 'PLA'; const size = Number(b.size_mm) || cur?.size_mm || 80; const detail = ['low', 'medium', 'high'].includes(b.detail) ? b.detail : cur?.detail || 'medium';
  const enteredMeters = b.filament_m !== undefined && b.filament_m !== '' && Number.isFinite(Number(b.filament_m)) && Number(b.filament_m) >= 0 ? Number(b.filament_m) : undefined;
  let grams = b.filament_g !== undefined && b.filament_g !== '' ? Number(b.filament_g) : cur?.filament_g, minutes = b.print_min !== undefined && b.print_min !== '' ? Math.round(Number(b.print_min)) : cur?.print_min, dims = b.dims !== undefined ? str(b.dims, 60) : cur?.dims, meters = 0, weight = b.weight_g !== undefined && b.weight_g !== '' ? Number(b.weight_g) : cur?.weight_g;
  if (!grams || !minutes) { const e = estimate({ shape, size_mm: size, detail, material }); grams = grams || e.grams; minutes = minutes || e.minutes; dims = dims || e.dims.join(' × ') + ' mm'; meters = enteredMeters ?? e.length_m; weight = weight || e.grams; }
  else meters = enteredMeters ?? +((grams / (core.DENS[material] || 1.24)) * 1000 / (Math.PI * 0.875 ** 2) / 1000).toFixed(1);
  const override = !!b.price_override; let price = override && b.price !== undefined ? cents(b.price) : calcPrice({ grams, meters });
  if (!override && cur && b.price !== undefined && cents(b.price) !== cur.price_cents && !b.auto_price) price = cents(b.price);
  let status = ['draft', 'published', 'hidden', 'coming_soon', 'pending'].includes(b.status) ? b.status : cur?.status || 'draft';
  if (who.partner && status === 'published' && !who.partner.auto_publish && cur?.status !== 'published') status = 'pending'; /* needs the owner's OK first */
  if (who.partner && status === 'published' && !who.partner.auto_publish && cur?.status === 'published' && (str(b.name, 80) !== cur.name)) status = 'pending';
  const f = { name, description: str(b.description, 3000), category_id: b.category_id ? Number(b.category_id) : null, price_cents: price, price_override: override ? 1 : 0, status, made_to_order: b.made_to_order ? 1 : 0, limited: b.limited ? 1 : 0, stock: Math.max(0, parseInt(b.stock) || 0), low_stock_at: Math.max(0, parseInt(b.low_stock_at ?? cur?.low_stock_at ?? 3)), auto_colors: b.auto_colors !== undefined ? (b.auto_colors ? 1 : 0) : (cur?.auto_colors || 0), colors: JSON.stringify((b.colors || []).map((c) => str(c, 30)).filter(Boolean)), qualities: JSON.stringify((b.qualities || ['standard']).filter((x) => QUALITY[x])), material, compat_materials: str(b.compat_materials, 120), size_mm: size, shape, detail, dims, weight_g: weight, print_min: minutes, filament_g: grams, filament_m: meters, images: JSON.stringify((b.images || []).filter((u) => /^\/uploads\/[\w.-]+$/.test(u) || /^https:\/\//.test(u)).slice(0, 10)), videos: JSON.stringify((b.videos || []).filter((u) => /^\/uploads\/[\w.-]+$/.test(u)).slice(0, 5)), model_file: /^\/uploads\/[\w.-]+\.stl$/.test(b.model_file || '') ? b.model_file : '', show_model: b.show_model !== undefined ? (b.show_model ? 1 : 0) : (cur?.show_model || 0), tags: str(b.tags, 200), is_custom: b.is_custom ? 1 : 0, featured: b.featured ? 1 : 0, release_date: str(b.release_date, 10), updated: nowIso() };
  if (id) { if (who.vendor !== undefined && !who.partner) f.vendor_id = who.vendor; q.run(`UPDATE products SET ${Object.keys(f).map((k) => k + '=?').join(',')} WHERE id=?`, ...Object.values(f), id); return id; }
  f.slug = core.uniqueSlug('products', name); f.created = nowIso(); f.vendor_id = who.partner ? who.partner.id : (who.vendor || 0);
  return q.run(`INSERT INTO products(${Object.keys(f).join(',')}) VALUES(${Object.keys(f).map(() => '?').join(',')})`, ...Object.values(f)).lastInsertRowid;
}

/* Remove a catalog item and every public feature that refers to it.
   Order snapshots are intentionally preserved as part of order history. */
function removeProducts(ids) {
  const wanted = [...new Set((Array.isArray(ids) ? ids : [ids]).map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))];
  const found = wanted.filter((id) => !!q.get('SELECT id FROM products WHERE id=?', id));
  if (!found.length) return 0;
  const removed = new Set(found);
  tx(() => {
    for (const id of found) {
      q.run('DELETE FROM reviews WHERE product_id=?', id);
      q.run('DELETE FROM recent_prints WHERE product_id=?', id);
      q.run('DELETE FROM ai_learn WHERE product_id=?', id);
      q.run('DELETE FROM products WHERE id=?', id);
    }
    // A bundle containing a deleted item is no longer sold publicly.
    for (const b of q.all('SELECT id,product_ids FROM bundles WHERE active=1')) {
      if (J(b.product_ids, []).map(Number).some((id) => removed.has(id))) q.run('UPDATE bundles SET active=0 WHERE id=?', b.id);
    }
    // Remove deleted IDs from item-specific discounts; disable a discount with no eligible items left.
    for (const d of q.all("SELECT id,product_ids,active FROM discounts WHERE scope='items'")) {
      const before = J(d.product_ids, []).map(Number), after = before.filter((id) => !removed.has(id));
      if (after.length !== before.length) q.run('UPDATE discounts SET product_ids=?,active=? WHERE id=?', JSON.stringify(after), after.length ? d.active : 0, d.id);
    }
  });
  core.bust();
  invalidateCatalog();
  return found.length;
}

const whoOf = (req, b = {}) => (isPartner(req.admin) ? { partner: req.admin } : (b.vendor_id !== undefined && b.vendor_id !== '' ? { vendor: Math.max(0, parseInt(b.vendor_id) || 0) } : {}));
app.post('/api/admin/products', adminRoute('products', (req, res) => { const id = writeProduct(req.body || {}, 0, whoOf(req, req.body)); core.bust(); invalidateCatalog(); logActivity(req.admin.email, 'Product created', req.body.name); res.json({ id, product: productView(q.get('SELECT * FROM products WHERE id=?', id), { admin: true }) }); }));
app.put('/api/admin/products/:id', adminRoute('products', (req, res) => {
  const before = ownP(req, +req.params.id); const id = writeProduct(req.body || {}, +req.params.id, whoOf(req, req.body)); core.bust(); invalidateCatalog(); const after = q.get('SELECT * FROM products WHERE id=?', id);
  if (before.price_cents !== after.price_cents) logActivity(req.admin.email, 'Price changed', `${after.name}: $${before.price_cents / 100} -> $${after.price_cents / 100}`);
  if (before.stock !== after.stock) logActivity(req.admin.email, 'Inventory changed', `${after.name}: ${before.stock} -> ${after.stock}`);
  if (before.status !== after.status) logActivity(req.admin.email, `Product ${after.status}`, after.name); else logActivity(req.admin.email, 'Product edited', after.name);
  res.json({ ok: true, product: productView(after, { admin: true }) });
}));
app.delete('/api/admin/products/:id', adminRoute('products', (req, res) => { const id = +req.params.id, p = ownP(req, id); removeProducts([id]); logActivity(req.admin.email, 'Product deleted', p.name); res.json({ ok: true, removed: 1 }); }));
app.post('/api/admin/upload', adminRoute('products', (req, res) => { res.json({ url: saveUpload(req.body?.data, 'any', 40 * 1048576) }); }));
app.get('/api/admin/preview/:id', adminRoute('products', (req, res) => { const p = ownP(req, +req.params.id); res.json(productView(p, { admin: true })); }));

/* categories, bundles, discounts, announcements, filament, prints */
const simple = (table, perm, cols, label, extra = {}) => {
  app.get(`/api/admin/${table}`, adminRoute(perm, (req, res) => res.json(q.all(`SELECT * FROM ${table} ORDER BY id DESC`))));
  app.post(`/api/admin/${table}`, adminRoute(perm, (req, res) => { const v = cols.map(([k, fn]) => fn(req.body?.[k], req.body)); if (extra.slug) { const i = cols.findIndex(([k]) => k === extra.slug); v.push(core.uniqueSlug(table, v[i])); } const r = q.run(`INSERT INTO ${table}(${cols.map(([k]) => k).concat(extra.slug ? ['slug'] : []).join(',')}) VALUES(${v.map(() => '?').join(',')})`, ...v); logActivity(req.admin.email, `${label} created`, String(v[0])); res.json({ id: r.lastInsertRowid }); }));
  app.put(`/api/admin/${table}/:id`, adminRoute(perm, (req, res) => { const v = cols.map(([k, fn]) => fn(req.body?.[k], req.body)); q.run(`UPDATE ${table} SET ${cols.map(([k]) => k + '=?').join(',')} WHERE id=?`, ...v, +req.params.id); logActivity(req.admin.email, `${label} updated`, String(v[0])); res.json({ ok: true }); }));
  app.delete(`/api/admin/${table}/:id`, adminRoute(perm, (req, res) => { if (table === 'categories') q.run('UPDATE products SET category_id=NULL WHERE category_id=?', +req.params.id); q.run(`DELETE FROM ${table} WHERE id=?`, +req.params.id); logActivity(req.admin.email, `${label} deleted`, String(req.params.id)); res.json({ ok: true }); }));
};
const S = (m) => (v) => str(v, m), N = (v) => Number(v) || 0, B = (v) => (v ? 1 : 0);
simple('categories', 'categories', [['name', S(60)], ['description', S(200)], ['sort', N]], 'Category', { slug: 'name' });
simple('bundles', 'bundles', [['name', S(80)], ['description', S(300)], ['product_ids', (v) => JSON.stringify((v || []).map(Number).filter(Boolean))], ['price_cents', (v, b) => (b.price !== undefined ? cents(b.price) : N(v))], ['active', B]], 'Bundle', { slug: 'name' });
const discountBody = (b = {}, id = 0) => {
  const kind = b.kind === 'fixed' ? 'fixed' : 'percent'; const value = Number(b.value); if (!(value > 0)) throw bad('Enter the discount amount.'); if (kind === 'percent' && value > 100) throw bad('A percent discount cannot be more than 100.');
  const visibility = b.visibility === 'public' ? 'public' : 'secret'; const scope = b.scope === 'items' ? 'items' : 'all'; const ids = (Array.isArray(b.product_ids) ? b.product_ids : []).map(Number).filter(Boolean).slice(0, 200);
  if (scope === 'items' && !ids.length) throw bad('Pick at least one item, or choose "Everything".');
  let code = str(b.code, 30).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (visibility === 'secret' && code.length < 3) throw bad('A secret discount needs a code of at least 3 letters or numbers (for example MARCUS10).');
  if (visibility === 'public' && !code) code = 'SALE-' + crypto.randomBytes(3).toString('hex').toUpperCase();
  if (q.get('SELECT id FROM discounts WHERE upper(code)=? AND id<>?', code, id)) throw bad('That code is already used by another discount.');
  return { code, kind, value, visibility, scope, product_ids: JSON.stringify(scope === 'items' ? ids : []), label: str(b.label, 60), active: b.active === false || b.active === 0 ? 0 : 1, max_uses: Math.max(0, Math.round(Number(b.max_uses) || 0)), expires: /^\d{4}-\d{2}-\d{2}$/.test(b.expires || '') ? b.expires : '' };
};
app.get('/api/admin/discounts', adminRoute('discounts', (req, res) => res.json({ discounts: q.all('SELECT * FROM discounts ORDER BY id DESC'), products: q.all("SELECT id,name FROM products WHERE status<>'archived' ORDER BY name") })));
app.post('/api/admin/discounts', adminRoute('discounts', (req, res) => { const d = discountBody(req.body); q.run('INSERT INTO discounts(code,kind,value,visibility,scope,product_ids,label,active,max_uses,expires) VALUES(?,?,?,?,?,?,?,?,?,?)', d.code, d.kind, d.value, d.visibility, d.scope, d.product_ids, d.label, d.active, d.max_uses, d.expires); logActivity(req.admin.email, `Discount added (${d.visibility})`, d.code); res.json({ ok: true }); }));
app.put('/api/admin/discounts/:id', adminRoute('discounts', (req, res) => { const id = +req.params.id; const d = discountBody(req.body, id); q.run('UPDATE discounts SET code=?,kind=?,value=?,visibility=?,scope=?,product_ids=?,label=?,active=?,max_uses=?,expires=? WHERE id=?', d.code, d.kind, d.value, d.visibility, d.scope, d.product_ids, d.label, d.active, d.max_uses, d.expires, id); logActivity(req.admin.email, 'Discount updated', d.code); res.json({ ok: true }); }));
app.delete('/api/admin/discounts/:id', adminRoute('discounts', (req, res) => { const d = q.get('SELECT code FROM discounts WHERE id=?', +req.params.id); q.run('DELETE FROM discounts WHERE id=?', +req.params.id); logActivity(req.admin.email, 'Discount deleted', d?.code || ''); res.json({ ok: true }); }));
simple('announcements', 'announcements', [['text', S(300)], ['level', (v) => (['info', 'warn', 'alert'].includes(v) ? v : 'info')], ['active', B]], 'Announcement');
const spoolBody = (b = {}) => [str(b.material, 10).toUpperCase() || 'PLA', str(b.color, 30), /^#[0-9a-f]{6}$/i.test(b.hex || '') ? b.hex : '', Number(b.grams) || 0, b.in_use ? 1 : 0, str(b.note, 100)];
const ownS = (req, id) => { const sp = q.get('SELECT * FROM spools WHERE id=?', id); if (!sp || sp.vendor_id !== (vend(req) ?? 0)) throw bad('Not found', 404); return sp; };
app.get('/api/admin/spools', adminRoute('filament', (req, res) => res.json(q.all('SELECT * FROM spools WHERE vendor_id=? ORDER BY id DESC', vend(req) ?? 0))));
app.post('/api/admin/spools', adminRoute('filament', (req, res) => { const v = spoolBody(req.body); const r = q.run('INSERT INTO spools(material,color,hex,grams,in_use,note,vendor_id) VALUES(?,?,?,?,?,?,?)', ...v, vend(req) ?? 0); core.bust(); logActivity(req.admin.email, 'Filament spool created', v[1]); res.json({ id: r.lastInsertRowid }); }));
app.put('/api/admin/spools/:id', adminRoute('filament', (req, res) => { ownS(req, +req.params.id); const v = spoolBody(req.body); q.run('UPDATE spools SET material=?,color=?,hex=?,grams=?,in_use=?,note=? WHERE id=?', ...v, +req.params.id); core.bust(); logActivity(req.admin.email, 'Filament spool updated', v[1]); res.json({ ok: true }); }));
app.delete('/api/admin/spools/:id', adminRoute('filament', (req, res) => { ownS(req, +req.params.id); q.run('DELETE FROM spools WHERE id=?', +req.params.id); core.bust(); logActivity(req.admin.email, 'Filament spool deleted', String(req.params.id)); res.json({ ok: true }); }));
app.post('/api/admin/recent-prints', adminRoute('photos', (req, res) => { if (vend(req) !== null) ownP(req, Number(req.body.product_id)); q.run('INSERT INTO recent_prints(product_id,image,caption,created) VALUES(?,?,?,?)', Number(req.body.product_id) || null, str(req.body.image, 200), str(req.body.caption, 120), nowIso()); logActivity(req.admin.email, 'Printed photo added'); res.json({ ok: true }); }));
app.get('/api/admin/recent-prints', adminRoute('photos', (req, res) => res.json(vend(req) !== null ? q.all('SELECT r.*,p.name FROM recent_prints r JOIN products p ON p.id=r.product_id WHERE p.vendor_id=? ORDER BY r.id DESC', vend(req)) : q.all('SELECT r.*,p.name FROM recent_prints r LEFT JOIN products p ON p.id=r.product_id ORDER BY r.id DESC'))));
app.delete('/api/admin/recent-prints/:id', adminRoute('photos', (req, res) => { if (vend(req) !== null && !q.get('SELECT 1 x FROM recent_prints r JOIN products p ON p.id=r.product_id WHERE r.id=? AND p.vendor_id=?', +req.params.id, vend(req))) throw bad('Not found', 404); q.run('DELETE FROM recent_prints WHERE id=?', +req.params.id); res.json({ ok: true }); }));

/* reviews, requests */
const ownR = (req, id) => { if (vend(req) !== null && !q.get('SELECT 1 x FROM reviews r JOIN products p ON p.id=r.product_id WHERE r.id=? AND p.vendor_id=?', id, vend(req))) throw bad('Not found', 404); };
app.get('/api/admin/reviews', adminRoute('reviews', (req, res) => res.json(q.all(`SELECT r.*,p.name product FROM reviews r LEFT JOIN products p ON p.id=r.product_id ${vend(req) !== null ? 'WHERE p.vendor_id=' + Number(vend(req)) : ''} ORDER BY (r.status='pending') DESC, r.id DESC LIMIT 200`))));
app.put('/api/admin/reviews/:id', adminRoute('reviews', (req, res) => { ownR(req, +req.params.id); const s = ['approved', 'rejected', 'pending'].includes(req.body.status) ? req.body.status : 'pending'; q.run('UPDATE reviews SET status=? WHERE id=?', s, +req.params.id); logActivity(req.admin.email, `Review ${s}`, String(req.params.id)); res.json({ ok: true }); }));
app.delete('/api/admin/reviews/:id', adminRoute('reviews', (req, res) => { ownR(req, +req.params.id); q.run('DELETE FROM reviews WHERE id=?', +req.params.id); res.json({ ok: true }); }));
app.get('/api/admin/requests', adminRoute('requests', (req, res) => res.json(q.all('SELECT * FROM requests ORDER BY (status=\'new\') DESC, id DESC LIMIT 300'))));
app.put('/api/admin/requests/:id', adminRoute('requests', (req, res) => { q.run('UPDATE requests SET status=? WHERE id=?', ['new', 'reviewed', 'planned', 'done', 'declined'].includes(req.body.status) ? req.body.status : 'reviewed', +req.params.id); res.json({ ok: true }); }));
app.delete('/api/admin/requests/:id', adminRoute('requests', (req, res) => { const id = +req.params.id; const row = q.get('SELECT attachment FROM requests WHERE id=?', id); if (row?.attachment && /^\/uploads\/[a-f0-9]{24}\.stl$/i.test(row.attachment)) files.del(path.basename(row.attachment)); q.run('DELETE FROM requests WHERE id=?', id); res.json({ ok: true }); }));

/* ---------- admin: orders ---------- */
const adminOrder = (o, periods) => ({ ...o, maker: core.makerName(o.vendor_id), items: J(o.items), timer: core.orderTimer(o, periods), designs: q.all('SELECT id,prompt,spec,est,price_cents,status FROM designs WHERE order_id=?', o.id).map((d) => ({ ...d, spec: J(d.spec, {}), est: J(d.est, {}) })) });
app.get('/api/admin/orders', adminRoute('orders', (req, res) => {
  const periods = core.pausePeriods(); const queue = [...buildQueue(vend(req) ?? 0), ...(vend(req) !== null ? [] : q.all('SELECT DISTINCT vendor_id v FROM orders WHERE vendor_id<>0').flatMap((r) => buildQueue(r.v)))]; const st = req.query.status; const { limit, offset } = pageOf(req, 60, 200);
  const where = [], args = [];
  if (vend(req) !== null) { where.push('vendor_id=?'); args.push(vend(req)); } else if (req.query.vendor !== undefined && req.query.vendor !== '') { where.push('vendor_id=?'); args.push(parseInt(req.query.vendor) || 0); }
  if (st === 'open') where.push("status IN ('received','approved','printing','ready')"); else if (st) { where.push('status=?'); args.push(str(st, 20)); }
  const text = str(req.query.q, 80).trim(); if (text) { where.push('(number LIKE ? OR lower(email) LIKE ? OR lower(name) LIKE ?)'); args.push(`%${text}%`, `%${text.toLowerCase()}%`, `%${text.toLowerCase()}%`); }
  const W = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = q.get(`SELECT COUNT(*) c FROM orders ${W}`, ...args).c;
  res.set('X-Total-Count', String(total)); res.set('Access-Control-Expose-Headers', 'X-Total-Count');
  const rows = q.all(`SELECT * FROM orders ${W} ORDER BY ${st === 'open' ? 'priority DESC, placed_at ASC' : 'id DESC'} LIMIT ? OFFSET ?`, ...args, limit, offset);
  const est = new Map(queue.map((x) => [x.id, x.est_date]));
  res.json(rows.map((o) => ({ ...adminOrder(o, periods), est_date: est.get(o.id) || null })));
}));
app.get('/api/admin/orders/:id', adminRoute('orders', (req, res) => { const o = ownO(req, +req.params.id); res.json(adminOrder(o, core.pausePeriods())); }));
app.get('/api/admin/orders/:id/qr.svg', adminRoute('orders', async (req, res) => { const o = ownO(req, +req.params.id); const svg = await QRCode.toString(`${BASE_URL()}/#/admin/orders/${o.id}`, { type: 'svg', margin: 2, width: 280 }); res.type('image/svg+xml'); if (req.query.download) res.set('Content-Disposition', `attachment; filename="${o.number}-admin-qr.svg"`); res.send(svg); }));
const STATUSES = ['received', 'approved', 'printing', 'ready', 'completed', 'cancelled'];
const STATUS_MAIL = { approved: 'order_approved', printing: 'printing_started', ready: 'order_ready', completed: 'order_completed', cancelled: 'cancel_approved' };
app.patch('/api/admin/orders/:id', adminRoute('orders', (req, res) => {
  const o = ownO(req, +req.params.id); const b = req.body || {}; const sets = {}; let mail = null;
  if (b.status && b.status !== o.status) {
    if (!STATUSES.includes(b.status)) throw bad('Invalid status.');
    if (['approved', 'printing', 'ready'].includes(b.status) && q.get("SELECT 1 x FROM designs WHERE order_id=? AND status='pending'", o.id)) throw bad('Review the custom design first (Custom Orders), then approve this order.');
    sets.status = b.status; if (['completed', 'cancelled'].includes(b.status)) sets.completed_date = localDate(); else sets.completed_date = '';
    mail = STATUS_MAIL[b.status];
    if (b.status === 'cancelled') { sets.cancel_request = o.cancel_request ? 'approved' : ''; if (o.inventory_applied) tx(() => adjustInventory(o, +1)); }
    if (b.status === 'approved' && getSetting('inventory_rule') === 'on_approval' && !o.inventory_applied) tx(() => adjustInventory(o, -1));
    if (o.status === 'cancelled' && b.status !== 'cancelled' && !o.inventory_applied) tx(() => adjustInventory(o, -1));
  }
  if (b.priority !== undefined) sets.priority = Math.max(-5, Math.min(5, parseInt(b.priority) || 0));
  if (b.admin_note !== undefined) sets.admin_note = str(b.admin_note, 500);
  if (b.total !== undefined && cents(b.total) !== o.total_cents) { sets.total_cents = cents(b.total); sets.price_override = 1; }
  if (Object.keys(sets).length) q.run(`UPDATE orders SET ${Object.keys(sets).map((k) => k + '=?').join(',')} WHERE id=?`, ...Object.values(sets), o.id);
  const n = q.get('SELECT * FROM orders WHERE id=?', o.id); if (mail && b.send_email !== false) orderMail(mail, n);
  logActivity(req.admin.email, 'Order updated', `${o.number}: ${Object.keys(sets).join(', ')}`); res.json(adminOrder(n, core.pausePeriods()));
}));
app.post('/api/admin/orders/:id/email', adminRoute('orders', async (req, res) => {
  const o = ownO(req, +req.params.id); const b = req.body || {};
  const kind = ['pickup_info', 'pickup_question', 'delay_notice', 'maintenance_notice', 'vacation_notice', 'custom', 'order_ready'].includes(b.kind) ? b.kind : 'custom';
  await orderMail(kind, o, { message: str(b.message, 1500), subject: str(b.subject, 120), reason: str(b.reason, 400), details: str(b.details, 600) }); logActivity(req.admin.email, 'Customer email sent', `${o.number}: ${kind}`); res.json({ ok: true });
}));
app.post('/api/admin/orders/:id/cancel-decision', adminRoute('orders', (req, res) => {
  const o = ownO(req, +req.params.id); if (o.cancel_request !== 'requested') throw bad('No open cancellation request.');
  if (req.body.approve) { if (o.inventory_applied) tx(() => adjustInventory(o, +1)); q.run("UPDATE orders SET status='cancelled', cancel_request='approved', completed_date=? WHERE id=?", localDate(), o.id); orderMail('cancel_approved', q.get('SELECT * FROM orders WHERE id=?', o.id)); }
  else { q.run("UPDATE orders SET cancel_request='rejected' WHERE id=?", o.id); orderMail('cancel_rejected', o, { reason: str(req.body.reason, 300) }); }
  logActivity(req.admin.email, req.body.approve ? 'Cancellation approved' : 'Cancellation rejected', o.number); res.json({ ok: true });
}));
app.get('/api/admin/queue', adminRoute('orders', (req, res) => {
  const qu = buildQueue(vend(req) ?? 0); const groups = {}; qu.forEach((x) => { if (x.group) (groups[x.group] = groups[x.group] || []).push(x.number); });
  res.json({ queue: [...qu], calendar: qu.calendar, groups: Object.entries(groups).filter(([, v]) => v.length > 1).map(([k, v]) => ({ key: k.replace('|', ' · '), orders: v })), paused: getSetting('pause_active') === '1', hours_per_day: getNum('hours_per_day') });
}));
app.get('/api/admin/designs', adminRoute('custom', (req, res) => res.json(q.all(`SELECT d.*,o.number,o.status ostatus,o.vendor_id FROM designs d LEFT JOIN orders o ON o.id=d.order_id ${vend(req) !== null ? 'WHERE o.vendor_id=' + Number(vend(req)) : ''} ORDER BY (d.status='pending') DESC, d.id DESC LIMIT 200`).map((d) => ({ ...d, maker: core.makerName(d.vendor_id) })).map((d) => ({ ...d, spec: J(d.spec, {}), est: J(d.est, {}) })))));
app.put('/api/admin/designs/:id', adminRoute('custom', (req, res) => {
  const d = q.get('SELECT * FROM designs WHERE id=?', +req.params.id); if (!d) throw bad('Not found', 404); const dOrder = q.get('SELECT * FROM orders WHERE id=?', d.order_id); if (vend(req) !== null && (!dOrder || dOrder.vendor_id !== vend(req))) throw bad('Not found', 404);
  const s = ['approved', 'rejected'].includes(req.body.status) ? req.body.status : null; if (!s) throw bad('Invalid status');
  q.run('UPDATE designs SET status=? WHERE id=?', s, d.id);
  if (s === 'approved' && req.body.publish) { const spec = J(d.spec, {}); const id = writeProduct({ name: `Custom ${spec.shape}: ${(spec.prompt || '').slice(0, 40)}`, description: spec.prompt, shape: spec.shape === 'scratch' ? 'scratch:' + (spec.prompt || '') : spec.shape, size_mm: spec.size_mm, material: spec.material, detail: spec.detail, status: 'draft', made_to_order: 1, is_custom: 1, colors: spec.color ? [spec.color] : [], qualities: ['standard'] }, 0, vend(req) !== null ? { partner: req.admin } : { vendor: dOrder?.vendor_id || 0 }); logActivity(req.admin.email, 'Design published as draft product', String(id)); }
  if (s === 'rejected') { const o = q.get('SELECT * FROM orders WHERE id=?', d.order_id); if (o && !['cancelled', 'completed'].includes(o.status)) orderMail('custom', o, { subject: `About your custom design (${o.number})`, message: 'We reviewed your custom design and cannot print it as submitted. We will email you suggestions, or you can adjust it in the Design Studio.' }); }
  logActivity(req.admin.email, `Design ${s}`, String(d.id)); res.json({ ok: true });
}));

/* ---------- free 3D model downloads (STL) ---------- */
const artCache = new Map();
app.get('/api/art/:slug.png', wrap(async (req, res) => {
  if (limited(req, res, 'art', 400, 600000)) return;
  const p = q.get(`SELECT * FROM products WHERE slug=? AND ${PUBLIC_WHERE}`, req.params.slug); if (!p) throw bad('Not found', 404);
  const color = /^[0-9a-f]{6}$/i.test(req.query.c || '') ? '#' + req.query.c : '#2f6bff'; const key = [p.slug, color, p.updated].join('|');
  let png = artCache.get(key);
  if (!png) { const r = await inWorker('artworker.js', { ...shapeJob(p), color, tier: 'high' }); if (r.error) throw bad('Could not draw that.', 500); png = Buffer.from(r); artCache.set(key, png); if (artCache.size > 80) artCache.delete(artCache.keys().next().value); }
  res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' }).send(png);
}));
const stlCache = new Map(); let masterBusy = false;
async function detailedStl(spec, name) {
  const tier = ['low', 'medium', 'high', 'ultra', 'master'].includes(spec.detail) ? spec.detail : 'high';
  const job = shapeJob({ shape: spec.shape, prompt: spec.prompt, draft: spec.draft, dims_mm: spec.dims_mm, size_mm: spec.size_mm, detail: tier === 'ultra' || tier === 'master' ? 'high' : tier, material: spec.material }); const key = JSON.stringify([job.shape, job.key, job.profile, spec.size_mm, spec.dims_mm, tier]);
  if (stlCache.has(key)) return stlCache.get(key);
  if (tier === 'master') { if (masterBusy) throw bad('Another Master-detail model is being built right now. Please try again in about a minute.', 429); masterBusy = true; }
  try {
    const buf = Buffer.from(await inWorker('meshworker.js', { ...job, tier, name })); stlCache.set(key, buf);
    let total = 0; for (const v of stlCache.values()) total += v.length; while ((stlCache.size > 12 || total > 200e6) && stlCache.size > 1) { const k0 = stlCache.keys().next().value; total -= stlCache.get(k0).length; stlCache.delete(k0); }
    return buf;
  } finally { if (tier === 'master') masterBusy = false; }
}
const sendBuf = (res, buf, name) => { res.set({ 'Content-Type': 'model/stl', 'Content-Disposition': `attachment; filename="${slugify(name)}.stl"`, 'Cache-Control': 'public, max-age=300' }); res.send(buf); };
/* Product STL downloads and previews are opt-in per item. */
app.get('/api/products/:slug/model.stl', wrap(async (req, res) => {
  const p = q.get(`SELECT * FROM products WHERE slug=? AND ${PUBLIC_WHERE}`, req.params.slug); if (!p) throw bad('Not found', 404);
  if (!p.show_model || !/^\/uploads\/[\w.-]+\.stl$/.test(p.model_file || '') || !files.has(path.basename(p.model_file))) throw bad('This product does not have a customer-visible 3D model.', 404);
  return sendBuf(res, files.get(path.basename(p.model_file)), p.slug);
}));
app.post('/api/design/stl', wrap(async (req, res) => {
  if (limited(req, res, 'stl', 60, 600000)) return;
  const spec = cleanSpec(req.body || {});
  const safety = await require('./lib/modelcreator').resolvePrompt(spec.prompt);
  if (safety.blocked) throw bad('That request cannot be used to generate a 3D model.', 400);
  sendBuf(res, await detailedStl(spec, spec.prompt || spec.shape), spec.prompt || spec.shape);
}));


/* ---------- real-model preview (welded compact mesh, two levels of detail) ---------- */
const prevCache = new Map();
async function previewBin(spec, lod, file) {
  const tier = lod === 'low' ? 'low' : 'high';
  const job = shapeJob({ shape: spec.shape, prompt: spec.prompt, draft: spec.draft, dims_mm: spec.dims_mm, size_mm: spec.size_mm, detail: 'high', material: spec.material }); const key = file ? 'f:' + file : JSON.stringify([job.shape, job.key, job.profile, spec.size_mm, spec.dims_mm, tier]);
  if (prevCache.has(key)) return prevCache.get(key);
  let buf;
  if (file && CF) throw Object.assign(new Error('browser'), { status: 501, computeJob: { file: 'stlpreview', data: { url: '/uploads/' + file } } });
  if (file) { const pm = require('./lib/previewmesh'); buf = pm.fromFlat(pm.stlToFlat(files.get(file))); }
  else { const r = await inWorker('meshworker.js', { ...job, tier, preview: true }); if (r && r.error) throw bad('Could not build the preview.', 500); buf = Buffer.from(r); }
  prevCache.set(key, buf); while (prevCache.size > 30) prevCache.delete(prevCache.keys().next().value);
  return buf;
}
const sendPrev = (res, buf) => res.set({ 'Content-Type': 'application/octet-stream', 'Cache-Control': 'public, max-age=300' }).send(buf);
app.get('/api/products/:slug/preview.bin', wrap(async (req, res) => {
  const p = q.get(`SELECT * FROM products WHERE slug=? AND ${PUBLIC_WHERE}`, req.params.slug); if (!p) throw bad('Not found', 404);
  if (!p.show_model || !/^\/uploads\/[\w.-]+\.stl$/.test(p.model_file || '') || !files.has(path.basename(p.model_file))) throw bad('This product does not have a customer-visible 3D model.', 404);
  const f = path.basename(p.model_file); const lod = req.query.lod === 'low' ? 'low' : 'medium';
  sendPrev(res, await previewBin({ shape: p.shape, size_mm: p.size_mm, material: p.material }, lod, f));
}));
app.post('/api/design/preview', wrap(async (req, res) => {
  if (limited(req, res, 'prev', 240, 600000)) return;
  const spec = cleanSpec(req.body || {});
  const safety = await require('./lib/modelcreator').resolvePrompt(spec.prompt);
  if (safety.blocked) throw bad('That request cannot be used to generate a 3D model.', 400);
  sendPrev(res, await previewBin(spec, req.body?.lod));
}));

/* ---------- admin: quick add, filament helper ---------- */
const slugify = core.slugify;
app.post('/api/admin/filament-parse', adminRoute('filament', (req, res) => res.json({ items: autofill.parseFilamentText(str(req.body?.text, 2000)) })));
app.get('/api/admin/color-options', adminRoute('products', (req, res) => {
  let colors = []; try { colors = JSON.parse(getSetting('custom_color_options') || '[]'); } catch {}
  res.json({ colors: Array.isArray(colors) ? colors.filter((x) => typeof x === 'string') : [] });
}));
app.post('/api/admin/color-options', adminRoute('products', (req, res) => {
  const color = str(req.body?.color, 30).trim().replace(/\s+/g, ' ');
  if (!color) throw bad('Enter a color name.');
  let colors = []; try { colors = JSON.parse(getSetting('custom_color_options') || '[]'); } catch {}
  if (!Array.isArray(colors)) colors = [];
  const original = ['Black','White','Blue','Red','Green','Purple','Orange','Yellow','Pink','Grey','Silver','Gold','Teal','Clear'];
  if ([...original, ...colors].some((x) => x.toLowerCase() === color.toLowerCase())) throw bad('That color already exists.');
  colors.push(color); setSetting('custom_color_options', JSON.stringify(colors)); logActivity(req.admin.email, 'Color option added', color); res.json({ ok: true, colors });
}));
app.delete('/api/admin/color-options', adminRoute('products', (req, res) => {
  const color = str(req.body?.color, 30).trim(), scope = String(req.body?.scope || '').toUpperCase();
  if (!color || !['ALL','CURRENT'].includes(scope)) throw bad('Choose ALL or CURRENT.');
  const original = ['Black','White','Blue','Red','Green','Purple','Orange','Yellow','Pink','Grey','Silver','Gold','Teal','Clear'];
  if (original.some((x) => x.toLowerCase() === color.toLowerCase())) throw bad('Original colors cannot be removed.');
  let colors = []; try { colors = JSON.parse(getSetting('custom_color_options') || '[]'); } catch {}
  colors = (Array.isArray(colors) ? colors : []).filter((x) => x.toLowerCase() !== color.toLowerCase());
  setSetting('custom_color_options', JSON.stringify(colors));
  let changed = 0;
  if (scope === 'ALL') {
    const V = vend(req), rows = q.all('SELECT id,colors FROM products' + (V !== null ? ' WHERE vendor_id=?' : ''), ...(V !== null ? [V] : []));
    for (const row of rows) {
      let arr = []; try { arr = JSON.parse(row.colors || '[]'); } catch {}
      const next = (Array.isArray(arr) ? arr : []).filter((x) => String(x?.name || x).toLowerCase() !== color.toLowerCase());
      if (next.length !== arr.length) { q.run('UPDATE products SET colors=?,updated=? WHERE id=?', JSON.stringify(next), nowIso(), row.id); changed++; }
    }
  }
  core.bust(); logActivity(req.admin.email, 'Color option removed', color + ' (' + scope + ')'); res.json({ ok: true, changed });
}));

app.post('/api/admin/spools-bulk', adminRoute('filament', (req, res) => {
  const items = (req.body?.items || []).slice(0, 40); let added = 0, updated = 0;
  tx(() => { for (const it of items) {
    const material = str(it.material, 10).toUpperCase() || 'PLA', color = str(it.color, 30); const grams = Math.max(0, Math.min(10000, Number(it.grams) || 0)); if (!color) continue;
    const ex = q.get('SELECT id FROM spools WHERE lower(material)=lower(?) AND lower(color)=lower(?) AND vendor_id=?', material, color, vend(req) ?? 0);
    if (ex) { q.run('UPDATE spools SET grams=? WHERE id=?', grams, ex.id); updated++; } else { q.run('INSERT INTO spools(material,color,hex,grams,in_use,note,vendor_id) VALUES(?,?,?,?,?,?,?)', material, color, '', grams, 0, '', vend(req) ?? 0); added++; }
  } });
  core.bust(); logActivity(req.admin.email, 'Filament updated', `${added} added, ${updated} updated`); res.json({ added, updated });
}));
/* The AI "complete this item" step. Uses ONLY the owner's own pictures: it builds a 3D model from them and draws
   extra pictures of that model. Nothing is fetched from other websites. */
const Worker = CF ? null : require(['worker', 'threads'].join('_')).Worker;
const inWorker = (file, data) => CF ? Promise.reject(Object.assign(new Error('This is built in your browser on this version of the site.'), { status: 501, computeJob: { file, data } })) : new Promise((resolve, reject) => { const w = new Worker(path.join(__dirname, 'lib', file), { workerData: data }); let done = false; w.once('message', (m) => { done = true; resolve(m); }); w.once('error', reject); w.once('exit', () => { if (!done) reject(new Error('The model builder stopped. Please try again.')); }); });
const shapeJob = (p) => { const e = core.estimate({ shape: p.shape, prompt: p.prompt, draft: p.draft, dims_mm: p.dims_mm, size_mm: p.size_mm, detail: p.detail, material: p.material }); const base = core.partsFor({ shape: p.shape, prompt: p.prompt, draft: p.draft }).parts[0]; const s = e.parts[0][4] / base[4]; return { parts: e.parts, cuts: e.cuts, profile: e.generator_profile || null, key: e.scratch_key || '', shape: p.shape, s, off: [e.parts[0][1] - s * base[1], e.parts[0][2] - s * base[2], e.parts[0][3] - s * base[3]] }; };
const busy = new Set();
const b64buf = (x) => (typeof x === 'string' ? Buffer.from(x, 'base64') : Buffer.from(x));
const ownMine = (p) => { const mine = J(p.ai_images); const own = J(p.images).filter((u) => /^\/uploads\/[\w.-]+$/.test(u) && !mine.includes(u)); return { mine, own }; };
const labelsOf = (p, labels) => { const saved = (() => { try { return JSON.parse(p.photo_labels || '{}'); } catch { return {}; } })(); return { ...saved, ...labels }; };
async function completeProduct(id, labels = {}) {
  const p = q.get('SELECT * FROM products WHERE id=?', id); if (!p) throw bad('Not found', 404);
  if (busy.has(id)) throw bad('This item is already being completed. Wait a moment.', 409); busy.add(id);
  try {
    const { own } = ownMine(p);
    const view = productView(p, { admin: true }); const colors = view.colors.filter((c) => c.available).slice(0, 3).map((c) => ({ name: c.name, hex: c.hex })); if (!colors.length && view.colors[0]) colors.push({ name: view.colors[0].name, hex: view.colors[0].hex });
    const lab = labelsOf(p, labels); const label = (u) => (['front', 'back', 'side', 'top'].includes(lab[u]) ? lab[u] : 'front');
    const base = { sizeMm: p.size_mm || 80, colors, shape: shapeJob(p), name: p.name, density: core.DENS[p.material] || 1.24 };
    if (CF) throw Object.assign(new Error('browser'), { status: 501, computeJob: { file: 'pipeline-worker.js', data: { ...base, photos: own.slice(0, 10).map((u) => ({ url: u, label: label(u) })) }, finish: { url: `/api/admin/products/${id}/ai-finish`, body: { labels: lab } } } });
    const r = await inWorker('pipeline-worker.js', { ...base, photos: own.slice(0, 10).map((u) => ({ buf: files.get(path.basename(u)), label: label(u) })) });
    return finishProduct(id, r, lab);
  } finally { busy.delete(id); }
}
function finishProduct(id, r, lab) {
  const p = q.get('SELECT * FROM products WHERE id=?', id); if (!p) throw bad('Not found', 404);
  if (!r || !r.ok) throw bad((r && r.reason) || 'Could not build the model.');
  const { mine, own } = ownMine(p);
  for (const u of mine) files.del(path.basename(u));
  if (/^\/uploads\/[\w.-]+\.stl$/.test(p.model_file || '')) files.del(path.basename(p.model_file));
  const file = crypto.randomBytes(12).toString('hex') + '.stl'; files.put(file, b64buf(r.stl));
  const dens = core.DENS[p.material] || 1.24; const grams = +Math.max(1, (r.vol / 1000) * dens * 0.32).toFixed(1); const minutes = Math.max(15, Math.round(grams * 4.6));
  const f = { images: JSON.stringify(own.slice(0, 10)), ai_images: '[]', ai_gallery: '[]', photo_labels: JSON.stringify(lab), model_file: '/uploads/' + file, model_source: r.source, updated: nowIso() };
  if (r.source !== 'shape') { Object.assign(f, { filament_g: grams, weight_g: grams, print_min: minutes, filament_m: +((grams / dens) * 1000 / (Math.PI * 0.875 ** 2) / 1000).toFixed(1), dims: r.dims.join(' × ') + ' mm' }); if (!p.price_override) f.price_cents = calcPrice({ grams, meters: f.filament_m }); }
  const oldPreviewNote = "\n\nSome pictures are computer-made previews generated from the owner's photos. They are not photos of a finished print.";
  const description = String(p.description || '');
  const cleanDescription = description.endsWith(oldPreviewNote) ? description.slice(0, -oldPreviewNote.length).trim() : description;
  if (cleanDescription !== description) f.description = cleanDescription;
  q.run(`UPDATE products SET ${Object.keys(f).map((k) => k + '=?').join(',')} WHERE id=?`, ...Object.values(f), id);
  return { source: r.source, made: 0, steps: r.steps, message: `3D model created. Kept ${Math.min(own.length, 10)} original uploaded photo(s). ${r.note}` };
}
/* the browser finished building the model (Cloudflare version): save everything it made */
app.post('/api/admin/products/:id/ai-finish', adminRoute('products', (req, res) => {
  const id = +req.params.id; ownP(req, id); const r = finishProduct(id, req.body?.result, req.body?.labels || {});
  logActivity(req.admin.email, 'AI completed product', String(id));
  res.json({ id, ...r, note: r.message, product: productView(q.get('SELECT * FROM products WHERE id=?', id), { admin: true }) });
}));
const lighten = (hex) => { const [r, g, b] = render.hexRgb(hex).map((v) => Math.min(255, Math.round(v * 1.3 + 20))); return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join(''); };
app.post('/api/admin/products/:id/ai-complete', adminRoute('products', async (req, res) => { ownP(req, +req.params.id); const r = await completeProduct(+req.params.id, req.body?.labels || {}); logActivity(req.admin.email, 'AI completed product', String(req.params.id)); res.json({ ...r, product: productView(q.get('SELECT * FROM products WHERE id=?', +req.params.id), { admin: true }) }); }));
app.post('/api/admin/quick-add', adminRoute('products', async (req, res) => {
  const b = req.body || {}; const name = str(b.name, 80); if (!name) throw bad('Please type the item name.');
  const price = Number(b.price); const material = core.DENS[b.material] ? b.material : 'PLA';
  const a = autofill.autoComplete({ name, material, size_mm: b.size_mm, description: str(b.description, 600) });
  const images = (b.images || []).filter((u) => /^\/uploads\/[\w.-]+$/.test(u)).slice(0, 10);
  const videos = (b.videos || []).filter((u) => /^\/uploads\/[\w.-]+$/.test(u)).slice(0, 5);
  const body = { name, description: a.description, category_id: a.category_id, status: b.publish ? 'published' : 'draft', tags: a.tags, shape: a.shape, material, size_mm: Math.max(5, Number(b.size_mm) || a.size_mm), detail: ['low','medium','high','ultra'].includes(b.detail) ? b.detail : a.detail, filament_g: a.filament_g, weight_g: a.weight_g, print_min: a.print_min, dims: a.dims, colors: (b.colors || []).map((c) => str(c, 30)).filter(Boolean), auto_colors: b.auto_colors === true, qualities: (Array.isArray(b.qualities) ? b.qualities : ['fast','standard','high']).filter((x) => ['fast','standard','high'].includes(x)), stock: Math.max(0, Number(b.stock) || 0), low_stock_at: Math.max(0, Number(b.low_stock_at) || 3), made_to_order: b.made_to_order !== false, limited: !!b.limited, featured: !!b.featured, images, videos, show_model: !!b.show_model };
  if (price > 0) { body.price = price; body.price_override = true; } else { body.price_override = false; }
  const id = writeProduct(body, 0, whoOf(req, b)); const r = await completeProduct(id, b.labels || {}); logActivity(req.admin.email, 'Quick-added product', name);
  res.json({ id, note: r.message, source: r.source, product: productView(q.get('SELECT * FROM products WHERE id=?', id), { admin: true }) });
}));


/* ---------- site look (theme, text edits, layout) ---------- */
app.get('/api/site-config', wrap((req, res) => { res.set('Cache-Control', 'no-cache'); const c = siteconfig.publicConfig(); const a = aikb.getCfg(); res.json({ ...c, ai: { enabled: a.enabled, name: a.name, greeting: a.greeting } }); }));
app.get('/api/admin/site-config', adminRoute('design', (req, res) => res.json({ ...siteconfig.get(), history: siteconfig.history(), presets: Object.entries(require('./public/theme-css.js').PRESETS).map(([k, v]) => ({ key: k, name: v.name, colors: v.colors })) })));
app.put('/api/admin/site-config', adminRoute('design', (req, res) => { const next = siteconfig.save(req.body || {}, req.admin.email, str(req.body?.label, 60) || 'Saved changes'); logActivity(req.admin.email, 'Site look saved', ''); res.json({ ok: true, ...next, history: siteconfig.history() }); }));
app.post('/api/admin/site-config/restore', adminRoute('design', (req, res) => { const r = siteconfig.restore(+req.body?.id, req.admin.email); if (!r) throw bad('That version no longer exists.', 404); logActivity(req.admin.email, 'Site look restored', String(req.body.id)); res.json({ ok: true, ...r, history: siteconfig.history() }); }));
app.post('/api/admin/site-upload', adminRoute('design', (req, res) => { res.json({ url: saveUpload(req.body?.data, 'image', 8 * 1048576) }); }));

/* ---------- AI knowledge base ---------- */
app.get('/api/admin/ai', adminRoute('aiteach', (req, res) => res.json({ config: aikb.getCfg(), kb: aikb.list(), unanswered: aikb.unanswered(), cats: aikb.CATS })));
app.put('/api/admin/ai/config', adminRoute('ai', (req, res) => { const c = aikb.saveCfg(req.body || {}); logActivity(req.admin.email, 'AI settings saved', ''); res.json(c); }));
const validateAiModelAttachment = (body) => {
  const url = String(body?.model_file || '');
  if (!url) return;
  const m = /^\/uploads\/([a-f0-9]{24}\.stl)$/i.exec(url);
  if (!m || !files.has(m[1])) throw bad('Upload a valid STL model before saving this AI answer.', 400);
};

app.post('/api/admin/ai/kb', adminRoute('aiteach', (req, res) => { validateAiModelAttachment(req.body || {}); const id = aikb.add(req.body || {}); if (req.body?.from_unanswered) q.run('DELETE FROM ai_unanswered WHERE id=?', +req.body.from_unanswered); logActivity(req.admin.email, 'AI knowledge added', String(id)); res.json({ id, kb: aikb.list(), unanswered: aikb.unanswered() }); }));
app.post('/api/admin/ai/model-upload', adminRoute('aiteach', (req, res) => {
  const url = saveUpload(req.body?.data, 'any', 30 * 1048576);
  if (!/\.stl$/i.test(url)) { const m = /^\/uploads\/([a-f0-9]{24}\.[a-z0-9]+)$/i.exec(url); if (m) files.del(m[1]); throw bad('Please upload an STL 3D model file.'); }
  res.json({ url });
}));
app.put('/api/admin/ai/kb/:id', adminRoute('aiteach', (req, res) => { validateAiModelAttachment(req.body || {}); aikb.update(+req.params.id, req.body || {}); res.json({ kb: aikb.list() }); }));
try {
  const modelcreator = require('./lib/modelcreator');
  modelcreator.init(db, q);
  modelcreator.install(app, { adminRoute, wrap, bad, str, limited, logActivity, files, previewBin, shapeJob, cleanSpec, sendPrev, saveUpload, db, q });
} catch (e) { console.error('modelcreator:', e.message); }
app.delete('/api/admin/ai/kb/:id', adminRoute('ai', (req, res) => { aikb.remove(+req.params.id); res.json({ kb: aikb.list() }); }));
app.delete('/api/admin/ai/unanswered/:id', adminRoute('aiteach', (req, res) => { if (req.params.id === 'all') q.run('DELETE FROM ai_unanswered'); else q.run('DELETE FROM ai_unanswered WHERE id=?', +req.params.id); res.json({ unanswered: aikb.unanswered() }); }));
app.post('/api/admin/ai/test', adminRoute('aiteach', async (req, res) => res.json(await assist(str(req.body?.message, 600), { noLog: true }))));
app.get('/api/admin/ai/export', adminRoute('ai', (req, res) => { res.set('Content-Disposition', 'attachment; filename="ai-knowledge.json"'); res.json({ entries: aikb.list().map(({ title, answer, keywords, category, link_label, link_url, model_file, model_name, enabled }) => ({ title, answer, keywords, category, link_label, link_url, model_file, model_name, enabled })) }); }));
app.post('/api/admin/ai/import', adminRoute('ai', (req, res) => { let n = 0, skipped = 0; for (const e of (req.body?.entries || []).slice(0, 300)) { try { aikb.add(e); n++; } catch { skipped++; } } logActivity(req.admin.email, 'AI knowledge imported', `${n} added, ${skipped} skipped`); res.json({ added: n, skipped, kb: aikb.list() }); }));

/* ---------- SEO + static ---------- */
const PUBLIC = path.join(__dirname, 'public');
const indexHtml = () => globalThis.__INDEX || require('fs').readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
const siteJson = () => { const c = siteconfig.publicConfig(); const a = aikb.getCfg(); return JSON.stringify({ edits: c.edits, layout: c.layout, ai: { enabled: a.enabled, name: a.name, greeting: a.greeting } }).replace(/</g, '\\u003c'); };
function sendIndex(res, { status = 200, route = '', head = '', body = '' } = {}) {
  let h = indexHtml(); if (head) h = h.replace(/<!--DEFAULT-->[\s\S]*?<!--\/DEFAULT-->/, ''); h = h.replace('<!--BASE-->', '<base href="/">').replace('<!--SEO-->', head).replace('<!--NOSCRIPT-->', body).replace('/*ROUTE*/', (route ? `window.__ROUTE=${JSON.stringify(route)};` : '') + `window.__SITE=${siteJson()};`).replace('<!--SEO-->', '<!--SEO--><style id="site-theme">' + siteconfig.publicConfig().css + '</style>');
  res.status(status).type('html').send(h);
}
app.get('/p/:slug', wrap((req, res) => {
  const p = q.get(`SELECT * FROM products WHERE slug=? AND ${PUBLIC_WHERE}`, req.params.slug); if (!p) return sendIndex(res, { status: 404, route: '/404' });
  const v = productView(p); const url = `${BASE_URL()}/p/${p.slug}`; const desc = `${p.name} — ${(p.description || '').slice(0, 140)} Starting at $${(p.price_cents / 100).toFixed(2)}. Printed to order by ${getSetting('store_name')}.`;
  const ld = { '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: p.description, image: v.images.map((i) => (i.startsWith('http') ? i : BASE_URL() + i)), brand: { '@type': 'Brand', name: getSetting('store_name') }, offers: { '@type': 'Offer', priceCurrency: 'USD', price: (p.price_cents / 100).toFixed(2), availability: v.orderable ? 'https://schema.org/InStock' : v.availability === 'coming_soon' ? 'https://schema.org/PreOrder' : 'https://schema.org/OutOfStock', url }, ...(v.rating_count ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: v.rating, reviewCount: v.rating_count } } : {}) };
  const head = `<title>${esc(p.name)} | ${esc(getSetting('store_name'))}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(url)}"><meta property="og:type" content="product"><meta property="og:title" content="${esc(p.name)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}">${v.images[0] ? `<meta property="og:image" content="${esc(v.images[0].startsWith('http') ? v.images[0] : BASE_URL() + v.images[0])}">` : ''}<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
  sendIndex(res, { route: `/product/${p.slug}`, head, body: `<h1>${esc(p.name)}</h1><p>${esc(p.description)}</p><p>Price: $${(p.price_cents / 100).toFixed(2)}</p>` });
}));
app.get('/sitemap.xml', wrap((req, res) => { const urls = [BASE_URL() + '/'].concat(q.all(`SELECT slug FROM products WHERE status='published'`).map((p) => `${BASE_URL()}/p/${p.slug}`)); res.type('xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${esc(u)}</loc></url>`).join('')}</urlset>`); }));
app.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${BASE_URL()}/sitemap.xml\n`));
const MIME = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm', stl: 'model/stl' };
app.get('/uploads/:name', wrap(async (req, res) => {
  const n = req.params.name; if (!/^[\w.-]+$/.test(n)) return res.status(404).type('text').send('Not found');
  const info = files.info?.(n); const b = info ? null : files.get(n);
  const total = info?.bytes ?? b?.length ?? 0; if (!total) return res.status(404).type('text').send('Not found');
  const range = req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
  let start = 0, end = total - 1, status = 200;
  if (range) { start = range[1] ? Number(range[1]) : Math.max(0, total - Number(range[2] || 0)); end = range[2] && range[1] ? Math.min(total - 1, Number(range[2])) : end; if (start > end || start >= total) return res.status(416).set('Content-Range', 'bytes */' + total).end(); status = 206; }
  res.status(status).set({ 'Content-Type': MIME[n.split('.').pop().toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1), ...(status === 206 ? { 'Content-Range': `bytes ${start}-${end}/${total}` } : {}), 'Cache-Control': 'public, max-age=604800', 'Content-Security-Policy': "default-src 'none'" });
  if (!info) return res.end(b.subarray(start, end + 1));
  let offset = 0;
  for (let i = 0; i < info.parts; i++) {
    const part = files.getPart(n, i); if (!part) return res.destroy();
    const partStart = offset, partEnd = offset + part.length - 1; offset += part.length;
    if (partEnd < start || partStart > end) continue;
    const slice = part.subarray(Math.max(0, start - partStart), Math.min(part.length, end - partStart + 1));
    if (!res.write(slice)) await new Promise((resolve) => res.once('drain', resolve));
  }
  res.end();
}));
if (!CF) { app.use('/fonts', express.static(path.join(PUBLIC, 'fonts'), { maxAge: '365d', immutable: true, index: false })); app.use(express.static(PUBLIC, { maxAge: '1h', index: false })); }
app.get('/', (req, res) => sendIndex(res));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((req, res) => sendIndex(res, { status: 404, route: '/404' }));

/* ---------- background jobs ---------- */
checkRed(); if (!CF) setInterval(checkRed, 10 * 60000)?.unref?.();
const backupIfDue = () => { if (CF) return; try { const fs = require('fs'); const dir = path.join(core.DATA_DIR, 'backups'); const f = fs.readdirSync(dir).filter((x) => x.endsWith('.db')).sort(); const last = f.length ? fs.statSync(path.join(dir, f[f.length - 1])).mtimeMs : 0; if (Date.now() - last > 6 * 3600000) core.runBackupAsync().catch((e) => console.error('backup failed', e.message)); } catch (e) { console.error('backup failed', e.message); } };
backupIfDue(); if (!CF) setInterval(backupIfDue, 3600000)?.unref?.();

const PORT = process.env.PORT || 3000;
if (require.main === module) app.listen(PORT, () => console.log(`Isaiah 3D running at ${BASE_URL()}`));
app.locals.runScheduledChecks = checkRed;

module.exports = app;
