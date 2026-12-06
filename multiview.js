'use strict';
// Multi-angle pipeline: (1) from the owner's picture(s) make a first 3D shape, (2) draw it from several angles,
// (3) stage some of those pictures, (4) rebuild the final 3D model from the SET of pictures by "carving":
// a point is kept only if it lies inside the outline in every picture (a visual hull), then smoothed.
// With one photo the other angles are inferred, not seen. With front/side/top photos the model is built from real views.
const { march } = require('./sdf');
const photo3d = require('./photo3d');

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

function bounds(F) { const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < F.length; i += 3) for (let k = 0; k < 3; k++) { if (F[i + k] < mn[k]) mn[k] = F[i + k]; if (F[i + k] > mx[k]) mx[k] = F[i + k]; } return { mn, mx }; }

// Outline (silhouette) of a mesh seen from an orthographic camera. Returns a test(x,y,z) -> boolean.
function silhouetteView(F, yaw, pitch, bb, res = 256) {
  const ctr = [(bb.mn[0] + bb.mx[0]) / 2, (bb.mn[1] + bb.mx[1]) / 2, (bb.mn[2] + bb.mx[2]) / 2]; const rad = Math.hypot(bb.mx[0] - bb.mn[0], bb.mx[1] - bb.mn[1], bb.mx[2] - bb.mn[2]) / 2 || 1;
  const c = [Math.cos(pitch) * Math.cos(yaw), Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch)]; const f = [-c[0], -c[1], -c[2]];
  const r = norm(cross(f, Math.abs(c[2]) > 0.98 ? [0, 1, 0] : [0, 0, 1])), u = cross(r, f); const sc = (res * 0.46) / rad;
  const proj = (x, y, z) => { const q = [x - ctr[0], y - ctr[1], z - ctr[2]]; return [res / 2 + dot(q, r) * sc, res / 2 - dot(q, u) * sc]; };
  const mask = new Uint8Array(res * res);
  for (let t = 0; t < F.length; t += 9) {
    const A = proj(F[t], F[t + 1], F[t + 2]), B = proj(F[t + 3], F[t + 4], F[t + 5]), C = proj(F[t + 6], F[t + 7], F[t + 8]);
    const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(res - 1, Math.ceil(Math.max(A[0], B[0], C[0]))), y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(res - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
    const den = (B[1] - C[1]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[1] - C[1]); if (Math.abs(den) < 1e-9) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x + 0.5, py = y + 0.5; const a = ((B[1] - C[1]) * (px - C[0]) + (C[0] - B[0]) * (py - C[1])) / den, b = ((C[1] - A[1]) * (px - C[0]) + (A[0] - C[0]) * (py - C[1])) / den, g = 1 - a - b; if (a >= -0.02 && b >= -0.02 && g >= -0.02) mask[y * res + x] = 1; }
  }
  return (x, y, z) => { const p = proj(x, y, z), i = Math.round(p[0] - 0.5), j = Math.round(p[1] - 0.5); return i >= 0 && j >= 0 && i < res && j < res && mask[j * res + i] === 1; };
}

// An owner photo with a known side: front / back / side / top. Scales are matched so the views agree in millimetres.
function photoViews(found, label, ref) {
  const { gw, gh, mask } = found; let x0 = gw, x1 = 0, y0 = gh, y1 = 0;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (mask[y * gw + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  const w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return { w, h, make(s, map) { return (x, y, z) => { const [hh, vv] = map(x, y, z); const i = Math.floor(cx + hh / s), j = Math.floor(cy - vv / s); return i >= 0 && j >= 0 && i < gw && j < gh && mask[j * gw + i] === 1; }; }, label, ref };
}

/**
 * photos: [{ found, label:'front'|'back'|'side'|'top' }]  (found from photo3d.findObject)
 * draft: Float32Array mesh used when there are no real side/top photos
 */
function carve({ photos = [], draft, sizeMm = 80, res = 120 }) {
  const views = []; let note = '';
  const front = photos.find((p) => p.label === 'front') || photos[0]; if (!front) throw new Error('No picture to build from.');
  const side = photos.find((p) => p.label === 'side'), top = photos.find((p) => p.label === 'top'), back = photos.find((p) => p.label === 'back');
  const F0 = photoViews(front.found, 'front'); const sF = sizeMm / Math.max(F0.w, F0.h); const Wmm = F0.w * sF, Hmm = F0.h * sF;
  views.push(F0.make(sF, (x, y, z) => [x, z]));
  let realViews = 1;
  if (back) { const B = photoViews(back.found, 'back'); views.push(B.make(Hmm / B.h, (x, y, z) => [-x, z])); realViews++; }
  if (side) { const S = photoViews(side.found, 'side'); views.push(S.make(Hmm / S.h, (x, y, z) => [y, z])); realViews++; }
  if (top) { const T = photoViews(top.found, 'top'); views.push(T.make(Wmm / T.w, (x, y, z) => [x, y])); realViews++; }
  let bb;
  if (side || top) {
    const depth = side ? photoViews(side.found, 'side').w * (Hmm / photoViews(side.found, 'side').h) : top ? photoViews(top.found, 'top').h * (Wmm / photoViews(top.found, 'top').w) : Wmm * 0.4;
    bb = { mn: [-Wmm / 2, -depth / 2, -Hmm / 2], mx: [Wmm / 2, depth / 2, Hmm / 2] }; note = `Built from ${realViews} real photo views (${photos.map((p) => p.label).join(', ')}).`;
  } else {
    if (!draft) throw new Error('No draft shape.');
    bb = bounds(draft); const ctr = [(bb.mn[0] + bb.mx[0]) / 2, (bb.mn[1] + bb.mx[1]) / 2, (bb.mn[2] + bb.mx[2]) / 2]; for (let i = 0; i < 3; i++) { bb.mn[i] -= ctr[i]; bb.mx[i] -= ctr[i]; }
    const D = new Float32Array(draft.length); for (let i = 0; i < draft.length; i += 3) for (let k = 0; k < 3; k++) D[i + k] = draft[i + k] - ctr[k];
    const angles = []; for (let k = 0; k < 16; k++) angles.push([(k * Math.PI) / 8, 0]); for (let k = 0; k < 8; k++) angles.push([(k * Math.PI) / 4 + 0.2, 0.6], [(k * Math.PI) / 4 + 0.2, -0.5]); angles.push([0, 1.45], [0, -1.45]);
    for (const [yaw, pitch] of angles) views.push(silhouetteView(D, yaw, pitch, bb));
    note = 'Only one real photo was given, so the other angles were inferred from it.';
  }
  const pad = Math.max(bb.mx[0] - bb.mn[0], bb.mx[1] - bb.mn[1], bb.mx[2] - bb.mn[2]) * 0.06; const mn = bb.mn.map((v) => v - pad), mx = bb.mx.map((v) => v + pad);
  const h = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / res; const dim = [0, 1, 2].map((i) => Math.ceil((mx[i] - mn[i]) / h) + 1); const [nx, ny, nz] = dim;
  // occupancy: kept only if inside the outline in every picture
  let occ = new Float32Array(nx * ny * nz); const I = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = mn[0] + i * h, y = mn[1] + j * h, z = mn[2] + k * h; let ok = 1; for (const v of views) if (!v(x, y, z)) { ok = 0; break; } occ[I(i, j, k)] = ok; }
  // smooth (two box blurs) so the carved steps become a soft, printable surface
  for (let pass = 0; pass < 3; pass++) { const o2 = new Float32Array(occ.length); for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let s = 0, n = 0; for (let dk = -1; dk <= 1; dk++) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = i + di, b = j + dj, c = k + dk; if (a < 0 || b < 0 || c < 0 || a >= nx || b >= ny || c >= nz) { n++; continue; } s += occ[I(a, b, c)]; n++; } o2[I(i, j, k)] = s / n; } occ = o2; }
  const field = (x, y, z) => { const i = Math.round((x - mn[0]) / h), j = Math.round((y - mn[1]) / h), k = Math.round((z - mn[2]) / h); return 0.5 - occ[I(i, j, k)]; };
  // the marching grid is in engine space (Y up) and the result is converted to STL space inside march(); so give it a field over (x, y_up, z)
  const F = march({ o: [mn[0], mn[2], -mx[1]], h, nx, ny: nz, nz: ny, field: (x, yu, z) => field(x, -z, yu), margin: 0.42 });
  return { tris: F, note, realViews };
}
module.exports = { carve, silhouetteView, bounds };
