'use strict';
// The whole "AI complete" picture-to-model job. Pure: no database. Runs inside a worker thread (see pipeline-worker.js).
//  1. read the owner's pictures  2. first 3D draft  3. draw it from several angles  4. stage some of the pictures
//  5. build the final 3D model from the set of pictures (carving)  6. draw the finished model for the gallery
const photo3d = require('./photo3d');
const mv = require('./multiview');
const render = require('./render');
const stl = require('./stl');
const sdf = require('./sdf');

const ANGLES = [['Front', -Math.PI / 2, 0.12], ['Three-quarter left', -Math.PI / 2 + 0.7, 0.28], ['Three-quarter right', -Math.PI / 2 - 0.7, 0.28], ['Side', 0, 0.1], ['Back', Math.PI / 2, 0.12], ['Top', -Math.PI / 2, 1.2]];

function run(job) {
  const { photos = [], sizeMm = 80, colors = [], shape = null, material = 'PLA', density = 1.24 } = job; const steps = [];
  const found = []; let failure = '';
  for (const ph of photos) { try { const f = photo3d.findObject(photo3d.decode(Buffer.from(ph.buf))); if (f.ok) found.push({ found: f, label: ph.label || 'front' }); else failure ||= f.reason; } catch (e) { failure ||= e.message; } }
  let draft, tris, source, note, color = (colors[0] && colors[0].hex) || null, cutout = null;
  // A single photo of a recognisable item (boat, dragon, car...) cannot give a trustworthy back or sides, and carving a
  // photo gives a puffy blob. So: build the clean, detailed template model for that item and show it in your in-stock filament colours.
  const template = found.length === 1 && shape && shape.shape && shape.shape !== 'figurine';
  if (template) {
    cutout = photo3d.cutoutPicture(found[0].found); steps.push('Read your picture and recognised a ' + shape.shape);
    tris = sdf.buildMesh({ parts: shape.parts, shape: shape.shape, s: shape.s, off: shape.off, tier: 'high' }); source = 'photo'; steps.push('Built a clean, detailed ' + shape.shape + ' model');
    note = 'Built from a detailed ' + shape.shape + ' template in your in-stock filament colours, because one photo cannot show the back or sides. Add more photos (back, side, top) to model your exact item.';
    color = color || found[0].found.color || '#2f6bff'; /* pictures use real filament colours the shop has in stock */
  } else if (found.length) {
    cutout = photo3d.cutoutPicture(found[0].found); steps.push(`Read ${found.length} picture${found.length > 1 ? 's' : ''}`);
    draft = require('./render').flatten(photo3d.orient(photo3d.reliefTriangles(found[0].found, sizeMm))); steps.push('Made a first 3D draft');
    // draw the draft from several angles, then rebuild the model from that set of pictures (plus any real side/top photos)
    const c = mv.carve({ photos: found, draft, sizeMm, res: found.length > 1 ? 150 : 170 }); tris = c.tris; note = c.note; source = c.realViews > 1 ? 'photos' : 'photo'; steps.push('Built the model from ' + (c.realViews > 1 ? 'your real photo angles' : 'the generated angles'));
    if (!color) { color = found[0].found.color; }
  } else {
    if (!shape) return { ok: false, reason: failure || 'No usable picture.' };
    tris = sdf.buildMesh({ parts: shape.parts, shape: shape.shape, s: shape.s, off: shape.off, tier: 'high' }); source = 'shape'; note = failure || 'No picture could be used, so a standard shape was detailed instead.'; color = color || '#2f6bff'; steps.push('Detailed a standard shape');
  }
  const bb = stl.flatBounds(tris); const vol = stl.flatVolume(tris); const dims = [0, 1, 2].map((i) => +(bb.mx[i] - bb.mn[i]).toFixed(1)).sort((a, b) => b - a);
  const pics = []; const add = (name, png) => pics.push({ name, png });
  if (cutout) add('Original photo, cut out', cutout);
  for (const [name, yaw, pitch] of ANGLES) add(name, render.renderPng(tris, { color, yaw, pitch, size: 560 }));
  steps.push(`Drew ${ANGLES.length} angles`);
  const list = (colors.length ? colors : [{ hex: color }]).slice(0, 3);
  list.forEach((c, i) => add(`Staged ${i + 1}`, render.renderPng(tris, { color: c.hex || color, yaw: -Math.PI / 2 + 0.55 - i * 0.25, pitch: 0.3, size: 640, stage: true, bg: i % 4 })));
  add('Staged detail', render.renderPng(tris, { color, yaw: -Math.PI / 2 - 0.4, pitch: 0.2, size: 640, stage: true, bg: 2 })); steps.push('Staged product shots');
  return { ok: true, source, note, color, steps, pics, vol, dims, stl: stl.flatToStl(tris, job.name || 'model'), tris: tris.length / 9 };
}
module.exports = { run };
