'use strict';
// Runs the heavy 3D work inside the visitor's browser (a Web Worker). Bundled into public/gen-worker.js by scripts/build-gen.js.
const { Buffer } = require('buffer');
globalThis.Buffer = Buffer;
const sdf = require('./sdf');
const previewmesh = require('./previewmesh');
const stl = require('./stl');
const render = require('./render');
const pipeline = require('./pipeline');

const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const grab = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error('Could not read a picture.'); return Buffer.from(await r.arrayBuffer()); };

async function run(file, w) {
  if (file === 'meshworker.js') { const F = sdf.buildMesh(w); return { bytes: w.preview ? previewmesh.fromFlat(F) : stl.flatToStl(F, w.name || 'model'), type: w.preview ? 'application/octet-stream' : 'model/stl' }; }
  if (file === 'artworker.js') { const F = sdf.buildMesh({ parts: w.parts, shape: w.shape, s: w.s, off: w.off, tier: w.tier || 'medium' }); return { bytes: render.renderPng(F, { color: w.color, yaw: -Math.PI / 2 + 0.55, pitch: 0.28, size: w.size || 560 }), type: 'image/png' }; }
  if (file === 'stlpreview') { const buf = await grab(w.url); return { bytes: previewmesh.fromFlat(previewmesh.stlToFlat(buf)), type: 'application/octet-stream' }; }
  if (file === 'pipeline-worker.js') {
    const photos = []; for (const p of w.photos) photos.push({ buf: await grab(p.url), label: p.label });
    const r = pipeline.run({ ...w, photos });
    if (!r.ok) return { json: { ok: false, reason: r.reason } };
    return { json: { ok: true, source: r.source, note: r.note, color: r.color, steps: r.steps, vol: r.vol, dims: r.dims, tris: r.tris, stl: b64(new Uint8Array(r.stl)), pics: r.pics.map((p) => ({ name: p.name, png: b64(new Uint8Array(p.png)) })) } };
  }
  throw new Error('Unknown job');
}
self.onmessage = async (ev) => {
  const { id, file, data } = ev.data;
  try { const r = await run(file, data); self.postMessage({ id, ok: true, ...r }); } catch (e) { self.postMessage({ id, ok: false, error: e.message || String(e) }); }
};
