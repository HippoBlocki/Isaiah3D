'use strict';
const { parentPort, workerData: w } = require('worker_threads');
try { const F = require('./sdf').buildMesh({ parts: w.parts, shape: w.shape, s: w.s, off: w.off, tier: w.tier || 'medium' }); parentPort.postMessage(require('./render').renderPng(F, { color: w.color, yaw: -Math.PI / 2 + 0.55, pitch: 0.28, size: w.size || 560 })); } catch (e) { parentPort.postMessage({ error: e.message }); }
