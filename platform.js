'use strict';
// Platform layer: the same code runs on Node (files + node:sqlite) or on Cloudflare (Durable Object SQLite + files stored in the database).
const CF = globalThis.__CF || null; // set by the Cloudflare entry before this app loads: { sql, storage }
const nodeReq = (n) => require(n); // kept dynamic so the Cloudflare bundle never tries to load Node-only modules

function openDb() {
  if (CF) {
    const sql = CF.sql;
    const run1 = (s, a) => sql.exec(s, ...a);
    return {
      exec(s) { if (/^\s*(PRAGMA|BEGIN|COMMIT|ROLLBACK|VACUUM)/i.test(s)) return; for (const part of splitSql(s)) sql.exec(part); },
      prepare(s) {
        return {
          get: (...a) => run1(s, a).toArray()[0],
          all: (...a) => run1(s, a).toArray(),
          run: (...a) => { const c = run1(s, a); c.toArray(); const id = sql.exec('SELECT last_insert_rowid() AS id').one().id; return { lastInsertRowid: id, changes: c.rowsWritten }; },
        };
      },
    };
  }
  const fs = nodeReq('fs'), path = nodeReq('path');
  const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
  for (const d of ['', 'uploads', 'backups']) fs.mkdirSync(path.join(DATA_DIR, d), { recursive: true });
  const { DatabaseSync } = nodeReq('node:sqlite');
  const db = new DatabaseSync(path.join(DATA_DIR, 'isaiah3d.db'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA synchronous=NORMAL; PRAGMA temp_store=MEMORY; PRAGMA cache_size=-65536; PRAGMA mmap_size=268435456; PRAGMA busy_timeout=5000;');
  return db;
}
// split a script into statements (our scripts never contain ';' inside strings except trigger bodies, handled by BEGIN..END depth)
function splitSql(s) {
  const out = []; let cur = '', depth = 0;
  for (const line of s.split('\n')) {
    cur += line + '\n';
    if (/\bBEGIN\b/i.test(line) && /CREATE\s+TRIGGER/i.test(cur)) depth = 1;
    if (depth && /\bEND\s*;?\s*$/i.test(line)) depth = 0;
    if (!depth && /;\s*$/.test(line)) { if (cur.trim() !== ';') out.push(cur); cur = ''; }
  }
  if (cur.trim()) out.push(cur);
  return out;
}
const transact = (db, fn) => (CF ? CF.storage.transactionSync(fn) : null);

/* ----- file storage (uploads, models, pictures): disk on Node, a table on Cloudflare ----- */
function makeFiles(db) {
  if (CF) {
    db.exec("CREATE TABLE IF NOT EXISTS files(name TEXT, part INTEGER, data BLOB, created TEXT DEFAULT '', PRIMARY KEY(name, part))"); /* a database row can't hold more than ~2 MB, so big files are stored in pieces */
    const CH = 1000000;
    return {
      put: (name, buf) => { const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf); db.prepare('DELETE FROM files WHERE name=?').run(name); const t = new Date().toISOString(); for (let i = 0, n = 0; i < u.length || n === 0; i += CH, n++) db.prepare('INSERT INTO files(name,part,data,created) VALUES(?,?,?,?)').run(name, n, (() => { const c = new Uint8Array(Math.min(CH, u.length - i)); c.set(u.subarray(i, i + CH)); return c.buffer; })(), t); },
      get: (name) => { const rows = db.prepare('SELECT data FROM files WHERE name=? ORDER BY part').all(name); return rows.length ? Buffer.concat(rows.map((r) => Buffer.from(r.data))) : null; },
      has: (name) => !!db.prepare('SELECT 1 x FROM files WHERE name=? AND part=0').get(name),
      del: (name) => { db.prepare('DELETE FROM files WHERE name=?').run(name); },
      size: () => db.prepare('SELECT COALESCE(SUM(LENGTH(data)),0) n FROM files').get().n,
    };
  }
  const fs = nodeReq('fs'), path = nodeReq('path');
  const UP = path.join(process.env.DATA_DIR || path.join(__dirname, '..', 'data'), 'uploads');
  const safe = (n) => path.join(UP, path.basename(n));
  return {
    put: (name, buf) => fs.writeFileSync(safe(name), buf),
    get: (name) => { try { return fs.readFileSync(safe(name)); } catch { return null; } },
    has: (name) => fs.existsSync(safe(name)),
    del: (name) => { try { fs.unlinkSync(safe(name)); } catch { /* already gone */ } },
    size: () => { try { return fs.readdirSync(UP).reduce((a, f) => a + fs.statSync(path.join(UP, f)).size, 0); } catch { return 0; } },
  };
}
module.exports = { CF, openDb, transact, makeFiles, splitSql };
