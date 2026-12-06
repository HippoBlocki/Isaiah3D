'use strict';
const { parentPort, workerData } = require('worker_threads');
try { parentPort.postMessage(require('./pipeline').run(workerData)); } catch (e) { parentPort.postMessage({ ok: false, reason: e.message }); }
