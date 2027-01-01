'use strict';
// Core: database, settings, business-day timer, pricing, shape engine, printability checks.
const platform = require('./platform');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = platform.CF ? '/cf' : (process.env.DATA_DIR || path.join(ROOT, 'data'));
const DB_PATH = path.join(DATA_DIR, 'isaiah3d.db');
const db = platform.openDb();
const files = platform.makeFiles(db);

db.exec(`
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS admins(id INTEGER PRIMARY KEY, email TEXT UNIQUE, name TEXT, pass TEXT, role TEXT DEFAULT 'staff', perms TEXT DEFAULT '[]', active INTEGER DEFAULT 1, created TEXT);
CREATE TABLE IF NOT EXISTS worker_codes(id INTEGER PRIMARY KEY, code TEXT UNIQUE, label TEXT, perms TEXT DEFAULT '[]', uses_left INTEGER DEFAULT 1, expires INTEGER DEFAULT 0, created TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, admin_id INTEGER, expires INTEGER);
CREATE TABLE IF NOT EXISTS categories(id INTEGER PRIMARY KEY, slug TEXT UNIQUE, name TEXT, description TEXT DEFAULT '', sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, slug TEXT UNIQUE, name TEXT, description TEXT DEFAULT '', category_id INTEGER, price_cents INTEGER DEFAULT 0, price_override INTEGER DEFAULT 0, status TEXT DEFAULT 'draft', made_to_order INTEGER DEFAULT 0, limited INTEGER DEFAULT 0, stock INTEGER DEFAULT 0, low_stock_at INTEGER DEFAULT 3, colors TEXT DEFAULT '[]', qualities TEXT DEFAULT '["standard"]', material TEXT DEFAULT 'PLA', compat_materials TEXT DEFAULT '', size_mm REAL DEFAULT 80, shape TEXT DEFAULT 'figurine', detail TEXT DEFAULT 'medium', dims TEXT DEFAULT '', weight_g REAL DEFAULT 0, print_min INTEGER DEFAULT 0, filament_g REAL DEFAULT 0, filament_m REAL DEFAULT 0, images TEXT DEFAULT '[]', videos TEXT DEFAULT '[]', model_file TEXT DEFAULT '', tags TEXT DEFAULT '', is_custom INTEGER DEFAULT 0, is_sample INTEGER DEFAULT 0, featured INTEGER DEFAULT 0, sales INTEGER DEFAULT 0, release_date TEXT DEFAULT '', created TEXT, updated TEXT);
CREATE TABLE IF NOT EXISTS spools(id INTEGER PRIMARY KEY, material TEXT, color TEXT, hex TEXT, grams REAL DEFAULT 1000, in_use INTEGER DEFAULT 0, note TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS bundles(id INTEGER PRIMARY KEY, slug TEXT UNIQUE, name TEXT, description TEXT DEFAULT '', product_ids TEXT DEFAULT '[]', price_cents INTEGER DEFAULT 0, active INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS discounts(id INTEGER PRIMARY KEY, code TEXT UNIQUE, kind TEXT DEFAULT 'percent', value REAL DEFAULT 10, active INTEGER DEFAULT 1, max_uses INTEGER DEFAULT 0, uses INTEGER DEFAULT 0, expires TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, number TEXT UNIQUE, name TEXT, email TEXT, items TEXT, subtotal_cents INTEGER, discount_cents INTEGER DEFAULT 0, total_cents INTEGER, discount_code TEXT DEFAULT '', delivery TEXT, relation TEXT, relation_other TEXT DEFAULT '', school TEXT DEFAULT '', notes TEXT DEFAULT '', status TEXT DEFAULT 'received', priority INTEGER DEFAULT 0, placed_at TEXT, placed_date TEXT, completed_date TEXT DEFAULT '', cancel_request TEXT DEFAULT '', cancel_reason TEXT DEFAULT '', red_alerted INTEGER DEFAULT 0, inventory_applied INTEGER DEFAULT 0, admin_note TEXT DEFAULT '', has_custom INTEGER DEFAULT 0, price_override INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS designs(id INTEGER PRIMARY KEY, order_id INTEGER, prompt TEXT, spec TEXT, est TEXT, price_cents INTEGER, status TEXT DEFAULT 'pending', created TEXT);
CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY, product_id INTEGER, name TEXT, rating INTEGER, body TEXT, image TEXT DEFAULT '', video TEXT DEFAULT '', verified INTEGER DEFAULT 0, status TEXT DEFAULT 'pending', created TEXT);
CREATE TABLE IF NOT EXISTS recent_prints(id INTEGER PRIMARY KEY, product_id INTEGER, image TEXT, caption TEXT DEFAULT '', created TEXT);
CREATE TABLE IF NOT EXISTS requests(id INTEGER PRIMARY KEY, kind TEXT, title TEXT, body TEXT, link TEXT DEFAULT '', contact TEXT DEFAULT '', attachment TEXT DEFAULT '', attachment_name TEXT DEFAULT '', status TEXT DEFAULT 'new', created TEXT);
CREATE TABLE IF NOT EXISTS announcements(id INTEGER PRIMARY KEY, text TEXT, level TEXT DEFAULT 'info', active INTEGER DEFAULT 1, created TEXT);
CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY, at TEXT, admin TEXT, action TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS outbox(id INTEGER PRIMARY KEY, at TEXT, to_addr TEXT, subject TEXT, body TEXT, kind TEXT, status TEXT, error TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS pauses(id INTEGER PRIMARY KEY, start_date TEXT, end_date TEXT, reason TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS counters(year INTEGER PRIMARY KEY, n INTEGER);
CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_email ON orders(email);
CREATE INDEX IF NOT EXISTS idx_products_status_sales ON products(status, sales DESC);
CREATE INDEX IF NOT EXISTS idx_products_status_created ON products(status, created DESC);
CREATE INDEX IF NOT EXISTS idx_products_status_price ON products(status, price_cents);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id, status);
CREATE INDEX IF NOT EXISTS idx_products_featured ON products(featured, status);
CREATE INDEX IF NOT EXISTS idx_orders_status_date ON orders(status, placed_date);
CREATE INDEX IF NOT EXISTS idx_orders_date ON orders(placed_date);
CREATE INDEX IF NOT EXISTS idx_orders_placed ON orders(placed_at);
CREATE INDEX IF NOT EXISTS idx_orders_name ON orders(name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id, status);
CREATE INDEX IF NOT EXISTS idx_reviews_status ON reviews(status, id);
CREATE INDEX IF NOT EXISTS idx_designs_order ON designs(order_id);
CREATE INDEX IF NOT EXISTS idx_designs_status ON designs(status);
CREATE INDEX IF NOT EXISTS idx_activity_at ON activity(at);
CREATE INDEX IF NOT EXISTS idx_requests_kind ON requests(kind, status, id);
CREATE INDEX IF NOT EXISTS idx_outbox_at ON outbox(at);
CREATE INDEX IF NOT EXISTS idx_spools_mc ON spools(material COLLATE NOCASE, color COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_prints_created ON recent_prints(created);
`);

const q = {
  all: (sql, ...p) => db.prepare(sql).all(...p),
  get: (sql, ...p) => db.prepare(sql).get(...p),
  run: (sql, ...p) => db.prepare(sql).run(...p),
};
for (const col of ["attachment TEXT DEFAULT ''", "attachment_name TEXT DEFAULT ''"]) { try { db.exec('ALTER TABLE requests ADD COLUMN ' + col); } catch { /* column already exists */ } }
for (const col of ["visibility TEXT DEFAULT 'secret'", "scope TEXT DEFAULT 'all'", "product_ids TEXT DEFAULT '[]'", "label TEXT DEFAULT ''"]) { try { db.exec('ALTER TABLE discounts ADD COLUMN ' + col); } catch { /* column already exists */ } }
for (const col of ["photo_labels TEXT DEFAULT '{}'", "ai_gallery TEXT DEFAULT '[]'", 'auto_colors INTEGER DEFAULT 0', "model_source TEXT DEFAULT ''", "ai_images TEXT DEFAULT '[]'", "show_model INTEGER DEFAULT 0"]) { try { db.exec('ALTER TABLE products ADD COLUMN ' + col); } catch { /* column already exists */ } }
for (const [t, cols] of [['admins', ["codename TEXT DEFAULT ''", "business TEXT DEFAULT ''", 'auto_publish INTEGER DEFAULT 1', 'vacation INTEGER DEFAULT 0', "vacation_message TEXT DEFAULT ''"]], ['products', ['vendor_id INTEGER DEFAULT 0']], ['spools', ['vendor_id INTEGER DEFAULT 0']], ['orders', ['vendor_id INTEGER DEFAULT 0', "group_no TEXT DEFAULT ''"]]]) for (const col of cols) { try { db.exec(`ALTER TABLE ${t} ADD COLUMN ${col}`); } catch { /* column already exists */ } }
db.exec('CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, partner_id INTEGER, sender TEXT, body TEXT, at TEXT, read INTEGER DEFAULT 0); CREATE INDEX IF NOT EXISTS idx_msg_partner ON messages(partner_id); CREATE TABLE IF NOT EXISTS buyer_access(id INTEGER PRIMARY KEY, code_hash TEXT UNIQUE, order_id INTEGER NOT NULL, vendor_id INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL); CREATE INDEX IF NOT EXISTS idx_buyer_access_order ON buyer_access(order_id); CREATE TABLE IF NOT EXISTS buyer_messages(id INTEGER PRIMARY KEY, access_id INTEGER NOT NULL, sender TEXT NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL, read INTEGER DEFAULT 0); CREATE INDEX IF NOT EXISTS idx_buyer_messages_access ON buyer_messages(access_id,id)');
let txDepth = 0;
const tx = (fn) => { if (txDepth > 0) return fn(); if (platform.CF) { txDepth++; try { return platform.transact(db, fn); } finally { txDepth--; } } db.exec('BEGIN IMMEDIATE'); txDepth++; try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; } finally { txDepth--; } };
const J = (s, d = []) => { try { return JSON.parse(s); } catch { return d; } };

/* ---------- settings ---------- */
const DEFAULTS = {
  store_name: 'Isaiah 3D',
  tagline: 'A neighborhood 3D-printing marketplace. Real printed models, made to order, delivered by hand — no accounts, no online payments.',
  tz: 'America/Indianapolis',
  pause_active: '0', pause_message: 'Isaiah 3D is taking a short break. You can still place orders, but they may take longer than usual.',
  shutdown_active: '0', shutdown_message: 'New orders are temporarily turned off while we fix a problem. You can still browse the store.',
  allow_orders_when_paused: '1',
  inventory_rule: 'on_order', // on_order | on_approval
  price_base: '1.50', price_per_gram: '0.09', price_per_hour: '0.45', price_per_meter: '0.14', price_min: '0',
  hours_per_day: '10',
  low_filament_g: '150',
  admin_notify_email: '',
  pickup_info: 'Pickups happen in a public or pre-approved place (for example a school office, library, or other public spot). We will email you to agree on the place and time. We never share or ask for home addresses.',
  payment_info: 'There is no online payment. You pay for your print in person when you pick it up, at the price shown on your order. Using the AI and the Design Studio is always free.',
  about: 'Isaiah 3D is a small 3D-printing shop. Browse ready-made models, find something online we can print, or design your own in the Design Studio.',
  contact_note: 'Questions? Use the AI assistant or place a note on your order.',
};
const getSetting = (k) => { const r = q.get('SELECT v FROM settings WHERE k=?', k); return r ? r.v : (DEFAULTS[k] ?? ''); };
const setSetting = (k, v) => q.run('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, String(v));
const getNum = (k) => Number(getSetting(k)) || 0;
// one-time move to the metre-based price equation (older databases had a $2.00 minimum that would break it)
if (!q.get("SELECT 1 FROM settings WHERE k='price_per_meter'")) { setSetting('price_per_meter', '0.14'); if (getSetting('price_min') === '2.00') setSetting('price_min', '0'); }
const PUBLIC_SETTINGS = ['store_name', 'tagline', 'about', 'pickup_info', 'payment_info', 'contact_note'];


// Full-text search for the shop (fast on huge catalogs). Falls back to LIKE if FTS5 is missing.
let FTS = false;
try {
  db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS products_fts USING fts5(name, tags, description, shape, content='products', content_rowid='id', tokenize='unicode61 remove_diacritics 2');
  CREATE TRIGGER IF NOT EXISTS products_ai AFTER INSERT ON products BEGIN INSERT INTO products_fts(rowid,name,tags,description,shape) VALUES(new.id,new.name,new.tags,new.description,new.shape); END;
  CREATE TRIGGER IF NOT EXISTS products_ad AFTER DELETE ON products BEGIN INSERT INTO products_fts(products_fts,rowid,name,tags,description,shape) VALUES('delete',old.id,old.name,old.tags,old.description,old.shape); END;
  CREATE TRIGGER IF NOT EXISTS products_au AFTER UPDATE OF name,tags,description,shape ON products BEGIN INSERT INTO products_fts(products_fts,rowid,name,tags,description,shape) VALUES('delete',old.id,old.name,old.tags,old.description,old.shape); INSERT INTO products_fts(rowid,name,tags,description,shape) VALUES(new.id,new.name,new.tags,new.description,new.shape); END;`);
  const n = db.prepare('SELECT COUNT(*) c FROM products').get().c, f = db.prepare('SELECT COUNT(*) c FROM products_fts_docsize').get().c;
  if (n !== f) db.exec("INSERT INTO products_fts(products_fts) VALUES('rebuild')");
  FTS = true;
} catch (e) { FTS = false; }

/* ---------- time / business-day clock ---------- */
const nowIso = () => new Date().toISOString();
function localDate(d = new Date()) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: getSetting('tz'), year: 'numeric', month: '2-digit', day: '2-digit' });
  return f.format(d); // YYYY-MM-DD
}
const dow = (ds) => new Date(ds + 'T12:00:00Z').getUTCDay(); // 0 Sun .. 6 Sat
const addDays = (ds, n) => new Date(new Date(ds + 'T12:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const isProcessingDay = (ds) => { const d = dow(ds); return d >= 1 && d <= 5; }; // Monday-Friday
const isOrderingDay = (ds) => dow(ds) !== 0; // Mon-Sat

function activeDaysSlow(startDate, throughDate, periods = pausePeriods()) {
  const today = localDate(); let n = 0;
  for (let d = startDate, i = 0; d <= throughDate && i < 800; d = addDays(d, 1), i++) { if (isProcessingDay(d) && !isPausedOn(d, periods, today)) n++; }
  return n;
}
function pausePeriods() { return q.all('SELECT * FROM pauses ORDER BY start_date'); }
function isPausedOn(ds, periods, today) {
  for (const p of periods) { const end = p.end_date || today; if (ds >= p.start_date && ds <= end) return true; }
  return false;
}
// Active business days elapsed: Monday-Friday days from order date through `through`, excluding paused days.
const dayNum = (ds) => Math.floor(Date.UTC(+ds.slice(0, 4), +ds.slice(5, 7) - 1, +ds.slice(8, 10)) / 86400000);
// Count Monday-Friday dates in [1970-01-01, 1970-01-01 + n days).
// 1970-01-01 was Thursday, so the first partial week is Thu, Fri, Sat, Sun, Mon, Tue, Wed.
const procBefore = (n) => {
  const weeks = Math.floor(n / 7), remainder = n - weeks * 7;
  return 5 * weeks + [0, 1, 2, 2, 2, 3, 4][remainder];
};
const procBetween = (a, b) => (b < a ? 0 : procBefore(b + 1) - procBefore(a));
function activeDays(startDate, throughDate, periods = pausePeriods()) {
  if (!startDate) return 0; const today = localDate(); let a = dayNum(startDate), b = Math.min(dayNum(throughDate), a + 799); if (b < a) return 0;
  let n = procBetween(a, b); const iv = [];
  for (const p of periods) { const s = Math.max(a, dayNum(p.start_date)), e = Math.min(b, dayNum(p.end_date || today)); if (e >= s) iv.push([s, e]); }
  iv.sort((x, y) => x[0] - y[0]); let cur = null;
  for (const [s, e] of iv) { if (cur && s <= cur[1] + 1) cur[1] = Math.max(cur[1], e); else { if (cur) n -= procBetween(cur[0], cur[1]); cur = [s, e]; } }
  if (cur) n -= procBetween(cur[0], cur[1]);
  return n;
}
// green 0-2, yellow 3-5, red 6+ (spec lists 1-2 / 3-4 / 6-7; day 5 is treated as yellow "warning")
const timerColor = (n) => (n <= 2 ? 'green' : n <= 5 ? 'yellow' : 'red');
const OPEN_STATUSES = ['received', 'approved', 'printing', 'ready'];
function orderTimer(o, periods = pausePeriods()) {
  const today = localDate();
  const through = o.completed_date || today;
  const n = activeDays(o.placed_date, through, periods);
  const done = ['completed', 'cancelled'].includes(o.status);
  let state = 'running', why = '';
  if (done) state = 'stopped';
  else if (isPausedOn(today, periods, today)) { state = 'paused'; why = 'Store is in pause mode'; }
  else if (!isProcessingDay(today)) { state = 'paused'; why = `${DAY_NAMES[dow(today)]} does not count`; }
  return { days: n, color: done ? 'done' : timerColor(n), state, why };
}
function storeState() {
  const today = localDate(); const day = dow(today);
  const shutdown = getSetting('shutdown_active') === '1';
  const paused = getSetting('pause_active') === '1';
  let canOrder = true, reason = '';
  if (shutdown) { canOrder = false; reason = getSetting('shutdown_message'); }
  else if (day === 0) { canOrder = false; reason = 'Sunday is closed for new orders. You can still browse, preview, and use the AI. Ordering reopens Monday.'; }
  else if (paused && getSetting('allow_orders_when_paused') !== '1') { canOrder = false; reason = getSetting('pause_message'); }
  return { today, weekday: DAY_NAMES[day], canOrder, reason, paused, pauseMessage: paused ? getSetting('pause_message') : '', shutdown, shutdownMessage: shutdown ? getSetting('shutdown_message') : '', timerActiveToday: isProcessingDay(today) && !paused };
}

/* ---------- colors / filament ---------- */
const COLOR_HEX = { Black: '#1b1d24', White: '#f1f3f8', Blue: '#2f6bff', Red: '#e5383b', Green: '#2fbf71', Purple: '#8e5bff', Orange: '#ff8a1f', Yellow: '#ffd23f', Pink: '#ff6fb5', Grey: '#8b93a7', Silver: '#c3cad8', Gold: '#d6a62c', Teal: '#14b8a6', Clear: '#cfe8ff' };
const colorHex = (name) => { const sp = q.get('SELECT hex FROM spools WHERE lower(color)=lower(?) AND hex!=\'\' LIMIT 1', name); return sp?.hex || COLOR_HEX[name] || '#7aa2ff'; };

/* ---------- tiny caches so listing thousands of products does not run thousands of queries ---------- */
const memos = [];
const memo = (ms, fn) => { let t = 0, v; const f = () => { const n = Date.now(); if (n - t > ms) { v = fn(); t = n; } return v; }; f.bust = () => { t = 0; }; memos.push(f); return f; };
const bust = () => memos.forEach((m) => m.bust());
const spoolIndex = memo(2000, () => { const by = new Map(), mats = new Map(); for (const sp of q.all('SELECT * FROM spools')) { const v = sp.vendor_id || 0; const k = v + '|' + String(sp.material).toLowerCase() + '|' + String(sp.color).toLowerCase(); if (!by.has(k)) by.set(k, []); by.get(k).push(sp); const mk = v + '|' + String(sp.material).toLowerCase(); if (!mats.has(mk)) mats.set(mk, new Map()); if (sp.grams > 0) mats.get(mk).set(String(sp.color).toLowerCase(), sp.color); } return { by, mats }; });
const catMap = memo(10000, () => new Map(q.all('SELECT id,slug,name FROM categories').map((c) => [c.id, { slug: c.slug, name: c.name }])));
const ratingMap = memo(10000, () => new Map(q.all("SELECT product_id, COUNT(*) c, AVG(rating) a FROM reviews WHERE status='approved' GROUP BY product_id").map((r) => [r.product_id, { c: r.c, a: r.a }])));
const publicDiscounts = memo(2000, () => q.all("SELECT * FROM discounts WHERE visibility='public' AND active=1"));
const estCache = new Map();
const estimateCached = (spec) => { const k = [spec.shape, spec.size_mm, spec.detail, spec.material].join('|'); let e = estCache.get(k); if (!e) { e = estimate({ ...spec, quality: 'standard' }); estCache.set(k, e); if (estCache.size > 3000) estCache.delete(estCache.keys().next().value); } return e; };
function colorStatus(material, color, gramsNeeded = 1, vendorId = 0) {
  const sp = spoolIndex().by.get((vendorId || 0) + '|' + String(material).toLowerCase() + '|' + String(color).toLowerCase()) || [];
  if (!sp.length) return { available: true, tracked: false, grams: null, low: false };
  const total = sp.reduce((a, s) => a + Math.max(0, s.grams), 0);
  return { available: total >= Math.max(gramsNeeded, 1), tracked: true, grams: Math.round(total), low: total < getNum('low_filament_g') };
}
const availableColorsFor = (material, grams = 1, vendorId = 0) => {
  const names = new Set(q.all('SELECT DISTINCT color FROM spools WHERE lower(material)=lower(?) AND vendor_id=?', material, vendorId || 0).map((r) => r.color));
  return [...names].filter((c) => colorStatus(material, c, grams, vendorId).available);
};

/* ---------- shape engine (parametric concept models) ---------- */
// part: [type, cx, cy, cz, a, b, c]  s=ellipsoid(rx,ry,rz) b=box(w,h,d) c=cylinder(r,h) n=cone(r,h); y is up, base at y=0
const SHAPES = {
  dragon: [['s', 0, 30, 0, 28, 20, 18], ['s', 22, 50, 0, 10, 14, 9], ['s', 28, 66, 0, 8, 13, 7.5], ['s', 32, 80, 0, 7.5, 9, 7], ['s', 40, 88, 0, 12, 7, 7], ['s', -34, 22, 0, 14, 8, 8], ['b', -11, 2, 12, 106, 4, 80]],
  animal: [['s', 0, 22, 0, 24, 16, 14], ['s', 26, 38, 0, 12, 11, 11], ['n', 30, 52, 7, 4, 9], ['n', 30, 52, -7, 4, 9], ['s', -26, 30, 0, 5, 20, 5], ['c', 14, 7, 8, 5, 14], ['c', 14, 7, -8, 5, 14], ['c', -14, 7, 8, 5, 14], ['c', -14, 7, -8, 5, 14]],
  robot: [['c', 10, 8, 0, 6, 16], ['c', -10, 8, 0, 6, 16], ['b', 0, 36, 0, 36, 40, 24], ['b', 0, 66, 0, 26, 20, 22], ['s', 6, 68, 11, 3.5, 3.5, 2], ['s', -6, 68, 11, 3.5, 3.5, 2], ['b', 24, 38, 0, 8, 30, 10], ['b', -24, 38, 0, 8, 30, 10], ['c', 0, 82, 0, 2, 12]],
  vase: [['c', 0, 3, 0, 22, 6], ['s', 0, 35, 0, 26, 32, 26], ['c', 0, 70, 0, 12, 16]],
  keychain: [['b', 0, 2, 0, 50, 4, 30], ['c', -30, 2, 0, 9, 4], ['b', 5, 6, 0, 30, 4, 10]],
  tower: [['c', 0, 4, 0, 35, 8], ['c', 0, 35, 0, 20, 54], ['n', 0, 75, 0, 24, 24], ['b', 0, 12, 22, 14, 16, 8]],
  car: [['b', 0, 12, 0, 70, 12, 30], ['b', -5, 24, 0, 36, 12, 26], ['s', 22, 7, 15, 7, 7, 3], ['s', 22, 7, -15, 7, 7, 3], ['s', -22, 7, 15, 7, 7, 3], ['s', -22, 7, -15, 7, 7, 3]],
  rocket: [['c', 0, 40, 0, 12, 60], ['n', 0, 80, 0, 12, 22], ['b', 14, 10, 0, 10, 20, 3], ['b', -14, 10, 0, 10, 20, 3], ['b', 0, 10, 14, 3, 20, 10], ['b', 0, 10, -14, 3, 20, 10]],
  stand: [['b', 0, 3, 0, 60, 6, 50], ['b', 0, 25, -15, 60, 40, 6], ['b', 0, 10, 12, 60, 10, 6]],
  figurine: [['c', 0, 2, 0, 30, 4], ['s', 0, 25, 0, 22, 25, 18], ['s', 0, 60, 0, 14, 14, 13]],
  boat: [['s', 0, 0, 0, 58, 8, 17], ['b', 6, 12, 0, 60, 7, 24], ['b', -24, 18, 0, 26, 13, 24], ['c', -14, 38, 0, 1, 14], ['b', -4, -17.5, 0, 108, 3.2, 34]],
};
const SHAPE_KEYWORDS = [
  ['boat', /\bboats?\b|yacht|launch\b|sailboat|canoe|kayak|ferry|cruiser|trawler|tugboat|\bship\b|motorboat|dinghy|schooner|catamaran|pilot ?house/], ['dragon', /dragon|wyvern|drake/], ['animal', /cat|kitten|dog|puppy|animal|fox|bear|wolf|bunny|rabbit|pet/],
  ['robot', /robot|mech|android|bot\b/], ['vase', /vase|planter|pot\b|cup|mug|bowl|jar/], ['keychain', /keychain|key chain|tag|charm/],
  ['tower', /castle|tower|lighthouse|building/], ['car', /\bcar\b|truck|vehicle|van\b|racer/], ['rocket', /rocket|spaceship|space ship|missile|shuttle/],
  ['stand', /stand|holder|dock|organizer|mount/],
];
const fuzzy = require('./fuzzy');
const shapeFromText = (t) => { t = (t || '').toLowerCase(); for (const [n, re] of SHAPE_KEYWORDS) if (re.test(t)) return n; return fuzzy.shapeFor(t) || 'figurine'; };

function partBox(p) {
  if (p[0] === 'k') { const r = Math.max(p[7], p[8]); return { min: [Math.min(p[1], p[4]) - r, Math.min(p[2], p[5]) - r, Math.min(p[3], p[6]) - r], max: [Math.max(p[1], p[4]) + r, Math.max(p[2], p[5]) + r, Math.max(p[3], p[6]) + r] }; }
  if (p[0] === 'w') { const r = p[10] / 2, X = [p[1], p[4], p[7]], Y = [p[2], p[5], p[8]], Z = [p[3], p[6], p[9]]; return { min: [Math.min(...X) - r, Math.min(...Y) - r, Math.min(...Z) - r], max: [Math.max(...X) + r, Math.max(...Y) + r, Math.max(...Z) + r] }; }
  const [t, x, y, z, a, b, c] = p;
  if (t === 's') return { min: [x - a, y - b, z - c], max: [x + a, y + b, z + c] };
  if (t === 'b') return { min: [x - a / 2, y - b / 2, z - c / 2], max: [x + a / 2, y + b / 2, z + c / 2] };
  return { min: [x - a, y - b / 2, z - a], max: [x + a, y + b / 2, z + a] }; // c, n
}
const partVol = (p) => { if (p[0] === 'k') { const L = Math.hypot(p[4] - p[1], p[5] - p[2], p[6] - p[3]); return Math.PI * (p[7] * p[7] + p[7] * p[8] + p[8] * p[8]) / 3 * L + (4 / 3) * Math.PI * p[7] ** 3 * .5; } if (p[0] === 'w') { const ux = p[4] - p[1], uy = p[5] - p[2], uz = p[6] - p[3], vx = p[7] - p[1], vy = p[8] - p[2], vz = p[9] - p[3]; return 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * p[10]; } const [t, , , , a, b, c] = p; return t === 's' ? (4 / 3) * Math.PI * a * b * c : t === 'b' ? a * b * c : t === 'c' ? Math.PI * a * a * b : (Math.PI * a * a * b) / 3; };
const partThin = (p) => { if (p[0] === 'k') return (p[7] + p[8]); if (p[0] === 'w') return p[10]; const [t, , , , a, b, c] = p; return t === 's' ? 2 * Math.min(a, b, c) : t === 'b' ? Math.min(a, b, c) : t === 'c' ? Math.min(2 * a, b) : Math.min(2 * a, b) * 0.9; };
const overlap = (A, B, tol = 0.6) => [0, 1, 2].every((i) => A.min[i] <= B.max[i] + tol && B.min[i] <= A.max[i] + tol);

const DENS = { PLA: 1.24, PETG: 1.27, ABS: 1.04, TPU: 1.21, ASA: 1.07 };
const RATE_G_PER_H = { fast: 24, standard: 15, high: 9 };
const QUALITY = { fast: { label: 'Fast', price: 0.9, fill: 0.9 }, standard: { label: 'Standard', price: 1, fill: 1 }, high: { label: 'High Quality', price: 1.25, fill: 1.1 } };
const BED = { x: 220, y: 220, z: 250 };

// Price equation (owner-set rate, default $0.14 per metre of filament):  price = rate x metres of filament
// Metres come from the real filament length when known, otherwise from grams (1.75 mm PLA is about 0.335 m per gram).
// Prices always round UP to a friendly price: 0.50, 0.99, 1.50, 1.99, then 2.00, 2.50, 2.99, 3.00, 3.50, 3.99 ... and so on upward.
function roundUpPrice(cents) {
  const c = Math.max(1, Math.round(cents)); if (c <= 50) return 50; if (c <= 99) return 99; if (c <= 150) return 150; if (c <= 199) return 199;
  for (let d = Math.floor(c / 100); ; d++) for (const add of [0, 50, 99]) { const v = d * 100 + add; if (v >= c && d >= 2) return v; }
}
function calcPrice({ grams = 0, meters, qty = 1 }) {
  const m = Number.isFinite(meters) ? meters : grams * 0.335;
  const cents = roundUpPrice(Math.max(getNum('price_min'), m * getNum('price_per_meter')) * 100);
  return cents * Math.max(1, qty);
}

// estimate(spec) -> geometry scaled to mm, filament, time, price, printability checks
/* FROM-SCRATCH MODELS: shape 'scratch' builds its parts from the words of the description (lib/modelcreator.js). Ready-made shapes still work when a visitor picks one. */
const mc = () => require('./modelcreator');
function partsFor(spec) { if (typeof spec.shape === 'string' && spec.shape.startsWith('scratch:')) spec = { ...spec, shape: 'scratch', prompt: spec.prompt || spec.shape.slice(8) }; if (spec.shape === 'scratch') { if (require('./design-safety').isRestrictedPrompt(spec.prompt)) throw Object.assign(new Error('That design request needs a safe, specific description before it can be generated.'), { status: 400 }); const g = mc().build(spec.prompt, spec.draft); return { parts: g.parts.map((p) => p.slice()), cuts: g.cuts.map((p) => p.slice()), g }; } const sh = SHAPES[spec.shape] ? spec.shape : 'figurine'; return { parts: SHAPES[sh].map((p) => p.slice()), cuts: [], g: null }; }
/* Stretches parts per axis so a model can be made to exact typed dimensions (x = length, y = height, z = width). */
function stretchPart(p, [sx, sy, sz]) {
  const q = p.slice(), t = p[0], av = Math.min(sx, sz);
  if (t === 's' || t === 'b') { q[1] *= sx; q[2] *= sy; q[3] *= sz; q[4] *= sx; q[5] *= sy; q[6] *= sz; }
  else if (t === 'c' || t === 'n') { q[1] *= sx; q[2] *= sy; q[3] *= sz; q[4] *= av; q[5] *= sy; }
  else if (t === 'k') { for (const i of [1, 4]) { q[i] *= sx; q[i + 1] *= sy; q[i + 2] *= sz; } q[7] *= av; q[8] *= av; }
  else if (t === 'w') { for (const i of [1, 4, 7]) { q[i] *= sx; q[i + 1] *= sy; q[i + 2] *= sz; } q[10] = (q[10] || 1.6) * av; }
  return q;
}
function estimate(spec) {
  if (typeof spec.shape === 'string' && spec.shape.startsWith('scratch:')) spec = { ...spec, shape: 'scratch', prompt: spec.prompt || spec.shape.slice(8) };
  const shape = spec.shape === 'scratch' ? 'scratch' : SHAPES[spec.shape] ? spec.shape : 'figurine';
  const { parts: parts0, cuts: cuts00, g: gen } = partsFor({ ...spec, shape });
  let parts = parts0, cuts0 = cuts00;
  { /* exact typed size (each side 10-200 mm), or grow any side that would come out under 10 mm */
    const bx = parts.map(partBox), rw = [0, 1, 2].map((i) => Math.max(...bx.map((b) => b.max[i])) - Math.min(...bx.map((b) => b.min[i])));
    let want = Array.isArray(spec.dims_mm) && spec.dims_mm.length === 3 && spec.dims_mm.every((v) => Number(v) > 0) ? spec.dims_mm.map((v) => Math.min(200, Math.max(10, Number(v)))) : null; /* [length, width, height] */
    if (!want) { const sz = Math.min(400, Math.max(10, Number(spec.size_mm) || 80)), k = sz / Math.max(...rw), d = rw.map((r) => r * k); if (Math.min(...d) < 10 && Number(spec.size_mm) <= 200) want = [d[0], d[2], d[1]].map((v) => Math.min(200, Math.max(10, v))); }
    if (want && rw.every((r) => r > 1e-6)) { const f = [want[0] / rw[0], want[2] / rw[1], want[1] / rw[2]], P0 = parts, C0 = cuts0; for (let it = 0; it < 6; it++) { parts = P0.map((p) => stretchPart(p, f)); const b2 = parts.map(partBox), r2 = [0, 1, 2].map((i) => Math.max(...b2.map((b) => b.max[i])) - Math.min(...b2.map((b) => b.min[i]))), e2 = [want[0] / r2[0], want[2] / r2[1], want[1] / r2[2]]; if (e2.every((v) => Math.abs(v - 1) < 0.004)) break; f[0] *= e2[0]; f[1] *= e2[1]; f[2] *= e2[2]; } cuts0 = C0.map((p) => stretchPart(p, f)); spec = { ...spec, size_mm: Math.max(...want) }; }
  }
  const boxes = parts.map(partBox);
  const bb = { min: [0, 1, 2].map((i) => Math.min(...boxes.map((b) => b.min[i]))), max: [0, 1, 2].map((i) => Math.max(...boxes.map((b) => b.max[i]))) };
  const raw = [0, 1, 2].map((i) => bb.max[i] - bb.min[i]);
  const maxD = Math.max(...raw);
  const detail = ['low', 'medium', 'high', 'ultra'].includes(spec.detail) ? spec.detail : spec.detail === 'master' ? 'ultra' : 'medium';
  const quality = QUALITY[spec.quality] ? spec.quality : 'standard';
  const material = DENS[spec.material] ? spec.material : 'PLA';
  const fillBase = { low: 0.22, medium: 0.32, high: 0.42, ultra: 0.48 }[detail] * QUALITY[quality].fill;
  const volUnits = Math.max(parts.reduce((a, p) => a + partVol(p), 0) * 0.82 - cuts0.reduce((a, p) => a + partVol(p), 0) * 0.6, parts.reduce((a, p) => a + partVol(p), 0) * 0.15);
  const calc = (size) => { const s = size / maxD; const mm3 = volUnits * s ** 3; const grams = (mm3 / 1000) * DENS[material] * fillBase; return { s, grams }; };
  let size = Math.min(400, Math.max(10, Number(spec.size_mm) || 80));
  let { s, grams } = calc(size);
  const cap = Number(spec.max_filament_g) || 0;
  let fitted = false, capOk = true;
  if (cap > 0 && grams > cap) {
    size = Math.max(10, size * Math.cbrt(cap / grams) * 0.98); ({ s, grams } = calc(size)); fitted = true; capOk = grams <= cap + 0.01;
  }
  const dims = raw.map((r) => +(r * s).toFixed(1));
  const lengthM = (grams / DENS[material]) * 1000 / (Math.PI * 0.875 ** 2) / 1000; // 1.75mm filament
  const detailTime = { low: 0.85, medium: 1, high: 1.2, ultra: 1.45 }[detail];
  const minutes = Math.round(((grams / RATE_G_PER_H[quality]) * 60 * detailTime) + 8);

  // printability
  const issues = []; const level = { ok: 0, warn: 1, bad: 2 };
  // 1. connectivity (union-find on overlapping part boxes)
  const par = boxes.map((_, i) => i); const f = (i) => (par[i] === i ? i : (par[i] = f(par[i])));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (overlap(boxes[i], boxes[j])) par[f(i)] = f(j);
  const comps = new Set(boxes.map((_, i) => f(i))).size;
  // 2. thin parts
  const thinParts = parts.filter((p) => partThin(p) * s < 1.2).length;
  // 3. overhangs
  const H = raw[1]; let overhang = 0;
  parts.forEach((p, i) => {
    const b = boxes[i]; if (b.min[1] - bb.min[1] < 0.03 * H) return;
    const supported = boxes.some((o, j) => j !== i && o.max[1] >= b.min[1] - 0.6 && o.min[1] < b.min[1] - 0.6 && o.min[0] < b.max[0] && o.max[0] > b.min[0] && o.min[2] < b.max[2] && o.max[2] > b.min[2]);
    if (!supported) overhang++;
  });
  const tooBig = dims[0] > BED.x || dims[2] > BED.y || dims[1] > BED.z; const tooSmall = Math.max(...dims) < 10;
  const articulated = !!spec.articulated;
  const supports = overhang > 0;
  const score = (supports ? 2 : 0) + (thinParts ? 1 : 0) + (detail === 'high' || detail === 'ultra' ? 1 : 0) + (articulated ? 2 : 0) + (minutes > 360 ? 1 : 0) + (Math.max(...dims) > 150 ? 1 : 0);
  const difficulty = score <= 1 ? 'Easy' : score <= 3 ? 'Moderate' : 'Challenging';
  const wastePct = supports ? 12 : 3; const wasteG = +(grams * wastePct / 100).toFixed(1);
  const checks = [];
  const add = (label, value, lv, hint = '') => checks.push({ label, value, level: lv, hint });
  if (comps > 1) add('Printability', 'Needs changes', 'bad', 'Some pieces are not touching, so they would print as separate loose parts. Try a different shape or detail.');
  else if (tooBig) add('Printability', 'Needs changes', 'bad', `This is bigger than our printer bed (about ${BED.x}×${BED.y}×${BED.z} mm). Please make it smaller.`);
  else if (tooSmall) add('Printability', 'Needs changes', 'bad', 'This is too tiny to print well. Try at least 10 mm.');
  else if (thinParts) add('Printability', 'Printable, with care', 'warn', 'A few parts are very thin and could snap. A larger size or higher quality helps.');
  else add('Printability', 'Looks good', 'ok');
  add('Support requirements', supports ? 'Supports needed' : 'No supports needed', supports ? 'warn' : 'ok', supports ? 'Some parts stick out in mid-air, so we add temporary supports and trim them off.' : '');
  add('Difficulty', difficulty, difficulty === 'Challenging' ? 'warn' : 'ok', articulated ? 'Moving (articulated) parts need High Quality and careful tuning.' : '');
  add('Estimated waste', `about ${wasteG} g (${wastePct}%)`, 'ok');
  add('Required material', material, 'ok');
  add('Estimated filament', `${grams.toFixed(1)} g · ${lengthM.toFixed(1)} m`, capOk ? 'ok' : 'bad', cap > 0 ? (fitted ? `Scaled down to ${dims.map((d) => d).join(' × ')} mm to stay under your ${cap} g limit.` : `Under your ${cap} g limit.`) : '');
  add('Estimated print time', fmtMinutes(minutes), 'ok');
  if (!capOk) add('Filament limit', `Cannot fit under ${cap} g`, 'bad', 'Even at the smallest size this needs more filament than your limit. Try lower detail or a higher limit.');
  const color = spec.color || '';
  let filament = { color, available: true, tracked: false, alternatives: [] };
  if (color) {
    const st = colorStatus(material, color, grams + wasteG);
    filament = { color, ...st, alternatives: st.available ? [] : availableColorsFor(material, grams + wasteG) };
    add('Filament available', st.available ? (st.tracked ? `${color} ${material} in stock` : `${color} ${material}`) : `${color} ${material} is not available right now`, st.available ? 'ok' : 'bad', st.available ? '' : (filament.alternatives.length ? `Available instead: ${filament.alternatives.join(', ')}.` : `No ${material} colors have enough filament right now.`));
  }
  const worst = Math.max(...checks.map((c) => level[c.level]));
  const verdict = worst === 2 ? 'blocked' : worst === 1 ? 'caution' : 'pass';
  // normalise parts: center x/z, base y=0, scale to mm
  const cx = (bb.min[0] + bb.max[0]) / 2, cz = (bb.min[2] + bb.max[2]) / 2;
  const f2 = (v) => +v.toFixed(2); const mv = (p) => { const q = p.slice(); const X = (v) => f2((v - cx) * s), Y = (v) => f2((v - bb.min[1]) * s), Z = (v) => f2((v - cz) * s); if (q[0] === 'k') { q[1] = X(q[1]); q[2] = Y(q[2]); q[3] = Z(q[3]); q[4] = X(q[4]); q[5] = Y(q[5]); q[6] = Z(q[6]); q[7] = f2(q[7] * s); q[8] = f2(q[8] * s); } else if (q[0] === 'w') { for (const i of [1, 4, 7]) q[i] = X(q[i]); for (const i of [2, 5, 8]) q[i] = Y(q[i]); for (const i of [3, 6, 9]) q[i] = Z(q[i]); q[10] = f2(q[10] * s); } return q; };
  const cutsOut = cuts0.map((p) => { if (p[0] === 'k' || p[0] === 'w') return mv(p); const [t, x, y, z, a, b2, c] = p; return [t, f2((x - cx) * s), f2((y - bb.min[1]) * s), f2((z - cz) * s), f2(a * s), f2(b2 * s), c === undefined ? 0 : f2(c * s)]; });
  const out = parts.map((p) => { if (p[0] === 'k' || p[0] === 'w') return mv(p); const [t, x, y, z, a, b2, c] = p; return [t, +((x - cx) * s).toFixed(2), +((y - bb.min[1]) * s).toFixed(2), +((z - cz) * s).toFixed(2), +(a * s).toFixed(2), +(b2 * s).toFixed(2), c === undefined ? 0 : +(c * s).toFixed(2)]; });
  const priceCents = calcPrice({ grams, meters: lengthM });
  return { shape, cuts: cutsOut, how: gen ? gen.how : null, gen_notes: gen ? gen.notes : null, generator_profile: gen ? gen.blueprint : null, scratch_key: gen ? gen.key : '', size_mm: +size.toFixed(1), dims, grams: +grams.toFixed(1), length_m: +lengthM.toFixed(1), minutes, quality, detail, material, price_cents: priceCents, checks, verdict, fitted, filament, parts: out, waste_g: wasteG, supports, difficulty };
}
function fmtMinutes(m) { const h = Math.floor(m / 60), r = m % 60; return h ? `${h} h ${r} min` : `${r} min`; }

/* ---------- products ---------- */
const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item';
function uniqueSlug(table, base, ignoreId = 0) { let s = slugify(base), i = 2; while (q.get(`SELECT id FROM ${table} WHERE slug=? AND id!=?`, s, ignoreId)) s = `${slugify(base)}-${i++}`; return s; }


// Visible ("public") discounts apply by themselves and show as a sale price. Secret ones need their code and are never listed.
const discountActive = (d) => d.active && !(d.expires && d.expires < localDate());
const discountApplies = (d, productId) => d.scope !== 'items' || J(d.product_ids).includes(Number(productId));
const discountOff = (d, cents) => Math.max(0, Math.min(cents, d.kind === 'fixed' ? Math.round(d.value * 100) : Math.round((cents * d.value) / 100)));
function publicSale(productId, cents) {
  let best = null;
  for (const d of publicDiscounts()) { if (!discountActive(d) || !discountApplies(d, productId)) continue; const off = discountOff(d, cents); if (off > 0 && (!best || off > best.off)) best = { off, d }; }
  return best;
}
const makerName = (id) => { if (!id) return 'Owner'; const a = q.get('SELECT codename,name FROM admins WHERE id=?', id); return a ? (a.codename || a.name) : 'Unknown'; };
function productView(p, { admin = false, light = false } = {}) {
  if (!p) return null;
  const listed = J(p.colors); const names0 = p.auto_colors ? [...new Set([...listed, ...(spoolIndex().mats.get((p.vendor_id || 0) + '|' + String(p.material).toLowerCase())?.values() || [])])] : listed;
  const colors = names0.map((name) => { const st = colorStatus(p.material, name, p.filament_g || 1, p.vendor_id); return { name, hex: colorHex(name), available: st.available, low: st.low, ...(admin ? { grams: st.grams, tracked: st.tracked } : {}) }; });
  const anyColor = colors.some((c) => c.available) || colors.length === 0;
  const vendorAway = !!(p.vendor_id && q.get("SELECT vacation FROM admins WHERE id=? AND role='partner'", p.vendor_id)?.vacation);
  const isNew = p.created && Date.now() - Date.parse(p.created) < 14 * 86400000;
  let availability, badges = [];
  if (p.status === 'coming_soon') { availability = 'coming_soon'; badges.push('Coming Soon'); }
  else if (!anyColor) { availability = 'out_of_stock'; badges.push('Out of Stock'); }
  else if (p.limited) { availability = p.stock > 0 ? 'in_stock' : 'out_of_stock'; badges.push(p.stock > 0 ? 'Limited Release' : 'Out of Stock'); }
  else if (p.made_to_order) { availability = 'made_to_order'; badges.push('Made to Order'); }
  else if (p.stock <= 0) { availability = 'out_of_stock'; badges.push('Out of Stock'); }
  else if (p.stock <= p.low_stock_at) { availability = 'low_stock'; badges.push('Low Stock'); }
  else { availability = 'in_stock'; badges.push('In Stock'); }
  if (vendorAway) { availability = 'vacation'; badges.push('Publisher on vacation'); }
  if (p.is_custom) badges.push('Custom');
  if (isNew && p.status === 'published') badges.push('New');
  const orderable = !vendorAway && p.status === 'published' && ['in_stock', 'low_stock', 'made_to_order'].includes(availability);
  const est = p.shape && (!light || admin) ? estimateCached({ shape: p.shape, size_mm: p.size_mm, detail: p.detail, material: p.material }) : null;
  const rating = ratingMap().get(p.id) || { c: 0, a: 0 };
  const cat = p.category_id ? catMap().get(p.category_id) || null : null;
  const generatedImages = new Set(J(p.ai_images));
  const v = {
    id: p.id, slug: p.slug, name: p.name, description: p.description, category: cat, price_cents: p.price_cents, ...(() => { const s = publicSale(p.id, p.price_cents); return s ? { sale_cents: p.price_cents - s.off, sale_label: s.d.label || (s.d.kind === 'percent' ? `${s.d.value}% off` : `$${s.d.value} off`) } : {}; })(), status: p.status, availability, badges, orderable,
    colors, qualities: J(p.qualities).filter((x) => QUALITY[x]), material: p.material, compat_materials: p.compat_materials, dims: p.dims, weight_g: p.weight_g, print_min: p.print_min,
    filament_g: p.filament_g, filament_m: p.filament_m, images: J(p.images).filter((u) => !generatedImages.has(u)), videos: J(p.videos), model_file: (admin || p.show_model) ? p.model_file : '', show_model: !!p.show_model, model_source: p.model_source || '', ai_gallery: [], tags: p.tags, limited: !!p.limited, stock: p.made_to_order ? null : p.stock,
    made_to_order: !!p.made_to_order, release_date: p.release_date, rating: rating.c ? +rating.a.toFixed(1) : 0, rating_count: rating.c, shape: p.shape, size_mm: p.size_mm, detail: p.detail,
    preview: est ? est.parts : [], is_custom: !!p.is_custom,
  };
  if (admin) Object.assign(v, { auto_colors: !!p.auto_colors, price_override: !!p.price_override, low_stock_at: p.low_stock_at, category_id: p.category_id, featured: !!p.featured, is_sample: !!p.is_sample, sales: p.sales, suggested_price_cents: calcPrice({ grams: p.filament_g, meters: p.filament_m, minutes: p.print_min }), updated: p.updated, vendor_id: p.vendor_id || 0, maker: makerName(p.vendor_id) });
  return v;
}

/* ---------- activity ---------- */
const logActivity = (admin, action, detail = '') => { bust(); return q.run('INSERT INTO activity(at,admin,action,detail) VALUES(?,?,?,?)', nowIso(), admin || 'system', action, String(detail).slice(0, 500)); };

/* ---------- backups ---------- */
async function runBackupAsync() {
  if (platform.CF) return 'cloudflare-managed';
  const fs = require('fs'); const { Worker } = require(['worker', 'threads'].join('_'));
  const name = `backup-${new Date().toISOString().replace(/[:.]/g, '-')}.db`; const file = path.join(DATA_DIR, 'backups', name);
  const r = await new Promise((resolve, reject) => { const w = new Worker(path.join(__dirname, 'backupworker.js'), { workerData: { dbPath: DB_PATH, file } }); w.once('message', resolve); w.once('error', reject); });
  if (!r.ok) throw new Error(r.error || 'Backup failed');
  const all = fs.readdirSync(path.join(DATA_DIR, 'backups')).filter((f) => f.endsWith('.db')).sort();
  while (all.length > 28) fs.unlinkSync(path.join(DATA_DIR, 'backups', all.shift()));
  return name;
}
function runBackup() {
  if (platform.CF) return 'cloudflare-managed';
  const fs = require('fs'); const name = `backup-${new Date().toISOString().replace(/[:.]/g, '-')}.db`;
  const file = path.join(DATA_DIR, 'backups', name);
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const all = fs.readdirSync(path.join(DATA_DIR, 'backups')).filter((f) => f.endsWith('.db')).sort();
  while (all.length > 28) fs.unlinkSync(path.join(DATA_DIR, 'backups', all.shift()));
  return name;
}

module.exports = { roundUpPrice, makerName, files, platform,
  db, q, tx, J, DATA_DIR, DB_PATH, ROOT, getSetting, setSetting, getNum, DEFAULTS, PUBLIC_SETTINGS, nowIso, localDate, dow, addDays, DAY_NAMES, isProcessingDay, isOrderingDay,
  pausePeriods, activeDays, orderTimer, timerColor, storeState, OPEN_STATUSES, COLOR_HEX, colorHex, colorStatus, availableColorsFor, SHAPES, shapeFromText, partsFor, estimate, calcPrice, fmtMinutes,
  QUALITY, DENS, bust, FTS_ON: () => FTS, estimateCached, publicSale, discountActive, discountApplies, discountOff, slugify, uniqueSlug, productView, logActivity, runBackup, runBackupAsync, memo, activeDaysSlow, crypto,
};

// Model Creator's AI modules import core; initialize only after core exports are ready.
try { require('./modelcreator').init(db, q); } catch (e) { console.error('Model creator tables:', e.message); }
