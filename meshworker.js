'use strict';
const { parentPort, workerData } = require('worker_threads');
try {
  const F = require('./sdf').buildMesh(workerData);
  parentPort.postMessage(workerData.preview ? require('./previewmesh').fromFlat(F) : require('./stl').flatToStl(F, workerData.name || 'model'));
} catch (e) { parentPort.postMessage({ error: e.message }); }
