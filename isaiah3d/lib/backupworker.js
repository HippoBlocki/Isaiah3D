'use strict';
// Makes a consistent copy of the database in the background so the website never freezes while backing up.
const { parentPort, workerData: w } = require('worker_threads');
const { DatabaseSync } = require('node:sqlite');
try { const d = new DatabaseSync(w.dbPath); d.exec('PRAGMA busy_timeout=20000'); d.exec(`VACUUM INTO '${String(w.file).replace(/'/g, "''")}'`); d.close(); parentPort.postMessage({ ok: true }); } catch (e) { parentPort.postMessage({ ok: false, error: e.message }); }
