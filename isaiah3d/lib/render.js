'use strict';
// Tiny software renderer: draws a triangle mesh (Z up, outward faces) to a PNG. No GPU or browser needed.
const zlib = require('zlib');

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const hexRgb = (h) => { const n = parseInt(String(h).replace('#', ''), 16) || 0x2f6bff; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

function crc32(buf) { return zlib.crc32 ? zlib.crc32(buf) >>> 0 : (() => { let c, crc = 0xffffffff; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; })(); }
function encodePng(rgb, w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

// Flat mesh helpers: a mesh is a Float32Array with 9 numbers per triangle (x,y,z of 3 corners).
const flatten = (tris) => { if (tris instanceof Float32Array) return tris; const f = new Float32Array(tris.length * 9); tris.forEach((t, i) => t.forEach((v, k) => { f[i * 9 + k * 3] = v[0]; f[i * 9 + k * 3 + 1] = v[1]; f[i * 9 + k * 3 + 2] = v[2]; })); return f; };

// Smooth normals, but keep sharp edges (crease angle ~ 50 degrees) so boxes stay boxy and spheres stay round.
function vertexNormals(T) {
  const n = T.length / 9; const fN = new Float32Array(n * 3); const by = new Map();
  const key = (i) => ((Math.round(T[i] * 50) + 32768) * 65536 + (Math.round(T[i + 1] * 50) + 32768)) * 65536 + (Math.round(T[i + 2] * 50) + 32768);
  for (let t = 0; t < n; t++) {
    const o = t * 9; const ux = T[o + 3] - T[o], uy = T[o + 4] - T[o + 1], uz = T[o + 5] - T[o + 2], vx = T[o + 6] - T[o], vy = T[o + 7] - T[o + 1], vz = T[o + 8] - T[o + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; fN[t * 3] = x / l; fN[t * 3 + 1] = y / l; fN[t * 3 + 2] = z / l;
    for (let k = 0; k < 3; k++) { const kk = key(o + k * 3); const a = by.get(kk); if (a) a.push(t); else by.set(kk, [t]); }
  }
  const out = new Float32Array(n * 9); const cosT = Math.cos((50 * Math.PI) / 180);
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    let x = 0, y = 0, z = 0; for (const j of by.get(key(t * 9 + k * 3))) if (fN[j * 3] * fN[t * 3] + fN[j * 3 + 1] * fN[t * 3 + 1] + fN[j * 3 + 2] * fN[t * 3 + 2] >= cosT) { x += fN[j * 3]; y += fN[j * 3 + 1]; z += fN[j * 3 + 2]; }
    const l = Math.hypot(x, y, z) || 1; out[t * 9 + k * 3] = x / l; out[t * 9 + k * 3 + 1] = y / l; out[t * 9 + k * 3 + 2] = z / l;
  }
  return out;
}

/**
 * tris: [[a,b,c],...] with points [x,y,z] (Z up). Returns a PNG Buffer.
 * opts: { color:'#2f6bff', yaw: radians, pitch: radians, size: 640 }
 */
function pedestal(T, rad) { // a low round display plinth under the model (STL space, Z up)
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < T.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], T[i + k]); mx[k] = Math.max(mx[k], T[i + k]); }
  const cx = (mn[0] + mx[0]) / 2, cy = (mn[1] + mx[1]) / 2, R = Math.max(mx[0] - mn[0], mx[1] - mn[1]) * 0.62 + 2, hh = Math.max(1.5, (mx[2] - mn[2]) * 0.06), z1 = mn[2], z0 = mn[2] - hh, N = 48, out = [];
  const ring = (z, j, r) => { const t = (2 * Math.PI * j) / N; return [cx + r * Math.cos(t), cy + r * Math.sin(t), z]; };
  for (let j = 0; j < N; j++) { const b0 = ring(z0, j, R), b1 = ring(z0, j + 1, R), t0 = ring(z1, j, R), t1 = ring(z1, j + 1, R); out.push(...b0, ...b1, ...t1, ...b0, ...t1, ...t0, cx, cy, z1, ...t0, ...t1); }
  void rad; return { tris: Float32Array.from(out), cx, cy, R, floor: z1 };
}
const BACKDROPS = [[5, 11, 26, 14, 36, 62], [30, 22, 18, 62, 40, 26], [120, 128, 146, 214, 220, 232], [10, 28, 24, 18, 62, 50]]; // dark, warm, light studio, green
function renderPng(trisIn, { color = '#2f6bff', yaw = 0.7, pitch = 0.45, size = 640, label = '', stage = false, bg = 0 } = {}) {
  const SS = 3, W = size * SS; const base = hexRgb(color); let T = flatten(trisIn); let NT = T.length / 9; const NM = NT; let ped = null;
  if (stage) { ped = pedestal(T); const m = new Float32Array(T.length + ped.tris.length); m.set(T); m.set(ped.tris, T.length); T = m; NT = T.length / 9; }
  const BD = BACKDROPS[bg % BACKDROPS.length];
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < T.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], T[i + k]); mx[k] = Math.max(mx[k], T[i + k]); }
  const ctr = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2]; const rad = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) / 2 || 1;
  const c = [Math.cos(pitch) * Math.cos(yaw), Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch)]; const f = [-c[0], -c[1], -c[2]];
  const r = norm(cross(f, [0, 0, 1])), u = cross(r, f); const scale = (W * 0.53) / rad;
  const proj = (p) => { const q = sub(p, ctr); return [W / 2 + dot(q, r) * scale, W * 0.52 - dot(q, u) * scale, dot(q, c)]; };
  const nrm = vertexNormals(T);
  // lights fixed to the camera: key upper-left, fill right, rim from behind
  const L1 = norm([-0.55 * r[0] + 0.65 * u[0] + 0.7 * c[0], -0.55 * r[1] + 0.65 * u[1] + 0.7 * c[1], -0.55 * r[2] + 0.65 * u[2] + 0.7 * c[2]]);
  const L2 = norm([0.8 * r[0] + 0.1 * u[0] + 0.4 * c[0], 0.8 * r[1] + 0.1 * u[1] + 0.4 * c[1], 0.8 * r[2] + 0.1 * u[2] + 0.4 * c[2]]);
  const buf = Buffer.alloc(W * W * 3); const zb = new Float32Array(W * W).fill(-1e9);
  let sh = null; if (ped) { const fp = proj([ped.cx, ped.cy, ped.floor - 0.01]); const rx = ped.R * scale * 1.18; sh = { x: fp[0], y: fp[1] + rx * 0.06, rx, ry: Math.max(rx * Math.abs(Math.sin(pitch)), rx * 0.12) }; }
  for (let y = 0; y < W; y++) { for (let x = 0; x < W; x++) { const d = Math.hypot(x / W - 0.5, y / W - 0.42) * 1.5; const k = Math.max(0, 1 - d); const o = (y * W + x) * 3; let dk = 1; if (sh) { const e = ((x - sh.x) / sh.rx) ** 2 + ((y - sh.y) / sh.ry) ** 2; dk = 1 - 0.6 * Math.exp(-e * 1.6); } buf[o] = (BD[0] + (BD[3] - BD[0]) * k) * dk; buf[o + 1] = (BD[1] + (BD[4] - BD[1]) * k) * dk; buf[o + 2] = (BD[2] + (BD[5] - BD[2]) * k) * dk; } }
  for (let ti = 0; ti < NT; ti++) {
    const o = ti * 9; const P = [proj([T[o], T[o + 1], T[o + 2]]), proj([T[o + 3], T[o + 4], T[o + 5]]), proj([T[o + 6], T[o + 7], T[o + 8]])];
    const minX = Math.max(0, Math.floor(Math.min(P[0][0], P[1][0], P[2][0]))), maxX = Math.min(W - 1, Math.ceil(Math.max(P[0][0], P[1][0], P[2][0])));
    const minY = Math.max(0, Math.floor(Math.min(P[0][1], P[1][1], P[2][1]))), maxY = Math.min(W - 1, Math.ceil(Math.max(P[0][1], P[1][1], P[2][1])));
    const den = (P[1][1] - P[2][1]) * (P[0][0] - P[2][0]) + (P[2][0] - P[1][0]) * (P[0][1] - P[2][1]); if (Math.abs(den) < 1e-9) continue;
    const fx = nrm[o] + nrm[o + 3] + nrm[o + 6], fy = nrm[o + 1] + nrm[o + 4] + nrm[o + 7], fz = nrm[o + 2] + nrm[o + 5] + nrm[o + 8]; if (fx * c[0] + fy * c[1] + fz * c[2] < -0.45) continue; // back face
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5, py = y + 0.5; const a = ((P[1][1] - P[2][1]) * (px - P[2][0]) + (P[2][0] - P[1][0]) * (py - P[2][1])) / den, b = ((P[2][1] - P[0][1]) * (px - P[2][0]) + (P[0][0] - P[2][0]) * (py - P[2][1])) / den, g = 1 - a - b;
      if (a < -1e-4 || b < -1e-4 || g < -1e-4) continue; const z = a * P[0][2] + b * P[1][2] + g * P[2][2]; const idx = y * W + x; if (z <= zb[idx]) continue; zb[idx] = z;
      const n = norm([a * nrm[o] + b * nrm[o + 3] + g * nrm[o + 6], a * nrm[o + 1] + b * nrm[o + 4] + g * nrm[o + 7], a * nrm[o + 2] + b * nrm[o + 5] + g * nrm[o + 8]]);
      const d1 = Math.max(0, dot(n, L1)), d2 = Math.max(0, dot(n, L2)); const h = norm([L1[0] + c[0], L1[1] + c[1], L1[2] + c[2]]); const spec = Math.pow(Math.max(0, dot(n, h)), 40) * 0.35; const rim = Math.pow(1 - Math.max(0, dot(n, c)), 3) * 0.35;
      const lit = 0.28 + 0.78 * d1 + 0.22 * d2; const oo = idx * 3;
      const bc = ti >= NM ? [74, 86, 118] : base; buf[oo] = Math.min(255, bc[0] * lit + 255 * spec + 40 * rim); buf[oo + 1] = Math.min(255, bc[1] * lit + 255 * spec + 190 * rim); buf[oo + 2] = Math.min(255, bc[2] * lit + 255 * spec + 255 * rim);
    }
  }
  // ambient occlusion from the depth buffer: creases, under-hulls and where parts meet get soft contact shadows
  { const R1 = Math.max(2, W * 0.010), R2 = R1 * 2.4, depth = (rad * 2) * 0.045; const dirs = []; for (let k = 0; k < 8; k++) dirs.push([Math.cos(k * 0.785398 + 0.3), Math.sin(k * 0.785398 + 0.3)]);
    const ao = new Float32Array(W * W);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const i = y * W + x; const z = zb[i]; if (z < -1e8) continue; let occ = 0, n = 0;
      for (const R of [R1, R2]) for (const [dx, dy] of dirs) { const xx = Math.round(x + dx * R), yy = Math.round(y + dy * R); if (xx < 0 || yy < 0 || xx >= W || yy >= W) continue; const zn = zb[yy * W + xx]; n++; if (zn < -1e8) continue; const dz = zn - z; if (dz > depth * 0.03) occ += Math.min(1, dz / depth) * (R === R1 ? 1.1 : 0.8); }
      ao[i] = n ? occ / n : 0; }
    for (let i = 0; i < W * W; i++) if (zb[i] > -1e8) { const k = 1 - Math.min(0.62, ao[i] * 1.5); buf[i * 3] *= k; buf[i * 3 + 1] *= k; buf[i * 3 + 2] *= k; } }
  const out = Buffer.alloc(size * size * 3); // 2x2 box downsample = anti-aliasing
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (let ch = 0; ch < 3; ch++) { let s = 0; for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) s += buf[((y * SS + dy) * W + x * SS + dx) * 3 + ch]; out[(y * size + x) * 3 + ch] = s / (SS * SS); }
  void label; return encodePng(out, size, size);
}
module.exports = { renderPng, encodePng, hexRgb, flatten };
