'use strict';
// Turns the owner's photo into a 3D model: cut the object out of its background, then "inflate" the outline
// into a solid, rounded relief (thick in the middle, thinner toward the edge). It is an approximation built from
// the photo's outline and colors: it cannot see the back or the depth of the real object.
const { PNG } = require('pngjs');
const jpeg = require('jpeg-js');
const { encodePng, hexRgb } = require('./render');
const { grabcut } = require('./grabcut');

function decode(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) { const p = PNG.sync.read(buf); return { w: p.width, h: p.height, data: p.data }; }
  if (buf[0] === 0xff && buf[1] === 0xd8) { const j = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 256 }); return { w: j.width, h: j.height, data: j.data }; }
  throw new Error('Use a JPG or PNG picture.');
}

// Box-average the picture down so the longest side is <= max cells.
function downscale({ w, h, data }, max = 170) {
  const s = Math.max(1, Math.max(w, h) / max); const gw = Math.max(2, Math.round(w / s)), gh = Math.max(2, Math.round(h / s));
  const out = new Float32Array(gw * gh * 4);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const x0 = Math.floor((gx * w) / gw), x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * w) / gw)), y0 = Math.floor((gy * h) / gh), y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * h) / gh)); let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * w + x) * 4; r += data[o]; g += data[o + 1]; b += data[o + 2]; a += data[o + 3]; n++; }
    const o = (gy * gw + gx) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = a / n;
  }
  return { gw, gh, px: out };
}
const med = (arr) => { const s = [...arr].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] || 0; };

// Returns { ok, reason, gw, gh, mask, color } where mask[y*gw+x] = 1 for the object.
// Is the border one plain color (studio backdrop, white sheet)? Then simple color-keying is enough; otherwise use GrabCut.
function plainBorder(px, gw, gh) {
  const o = []; for (let x = 0; x < gw; x++) { o.push(x * 4, ((gh - 1) * gw + x) * 4); } for (let y = 0; y < gh; y++) { o.push(y * gw * 4, (y * gw + gw - 1) * 4); }
  const m = [0, 1, 2].map((c) => o.reduce((a, i) => a + px[i + c], 0) / o.length); const sd = Math.sqrt(o.reduce((a, i) => a + (px[i] - m[0]) ** 2 + (px[i + 1] - m[1]) ** 2 + (px[i + 2] - m[2]) ** 2, 0) / o.length);
  return sd < 32;
}

/** opts: { rect:[x0,y0,x1,y1] as 0..1 fractions of the picture where the item is, hints:{keep:[[x,y,r]],drop:[[x,y,r]]} brush dots as fractions } */
function findObject(img, opts = {}) {
  let { gw, gh, px } = downscale(img, 170); let usedGrabcut = false;
  const alphaProbe = (() => { let t = 0; for (let i = 0; i < gw * gh; i++) if (px[i * 4 + 3] < 128) t++; return t > gw * gh * 0.02; })();
  if (!alphaProbe && (opts.rect || opts.hints || !plainBorder(px, gw, gh))) { ({ gw, gh, px } = downscale(img, 240)); usedGrabcut = true; }
  const N = gw * gh; const mask = new Uint8Array(N);
  const hasAlpha = (() => { let t = 0; for (let i = 0; i < N; i++) if (px[i * 4 + 3] < 128) t++; return t > N * 0.02; })();
  if (hasAlpha) { for (let i = 0; i < N; i++) mask[i] = px[i * 4 + 3] >= 128 ? 1 : 0; }
  else if (usedGrabcut) {
    const mg = Math.round(Math.min(gw, gh) * 0.04); const r = opts.rect || [0, 0, 1, 1]; const rect = opts.rect ? [Math.round(r[0] * gw), Math.round(r[1] * gh), Math.round(r[2] * gw), Math.round(r[3] * gh)] : [mg, mg, gw - mg, gh - mg];
    let hints = null; if (opts.hints) { hints = new Uint8Array(N); const dot = (list, v) => { for (const [fx, fy, fr] of list || []) { const cx = fx * gw, cy = fy * gh, rr = Math.max(1.5, (fr || 0.02) * Math.max(gw, gh)); for (let y = Math.max(0, Math.floor(cy - rr)); y <= Math.min(gh - 1, Math.ceil(cy + rr)); y++) for (let x = Math.max(0, Math.floor(cx - rr)); x <= Math.min(gw - 1, Math.ceil(cx + rr)); x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= rr * rr) hints[y * gw + x] = v; } }; dot(opts.hints.keep, 1); dot(opts.hints.drop, 2); }
    mask.set(grabcut(px, gw, gh, rect, { hints }));
  }
  else {
    const border = []; for (let x = 0; x < gw; x++) { border.push((x) * 4, ((gh - 1) * gw + x) * 4); } for (let y = 0; y < gh; y++) { border.push((y * gw) * 4, (y * gw + gw - 1) * 4); }
    const bg = [0, 1, 2].map((ch) => med(border.map((o) => px[o + ch])));
    const bd = border.map((o) => Math.hypot(px[o] - bg[0], px[o + 1] - bg[1], px[o + 2] - bg[2])); const thr = Math.max(62, med(bd) * 2 + 45); // tolerant of soft shadows and uneven lighting
    for (let i = 0; i < N; i++) mask[i] = Math.hypot(px[i * 4] - bg[0], px[i * 4 + 1] - bg[1], px[i * 4 + 2] - bg[2]) > thr ? 1 : 0;
  }
  // smooth speckles: majority filter twice
  for (let pass = 0; pass < 1; pass++) { const c = mask.slice(); for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) { let s = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += c[(y + dy) * gw + x + dx]; mask[y * gw + x] = s >= 5 ? 1 : 0; } }
  // close small gaps (thin parts such as ears or handles stay attached): dilate then erode by 2 cells
  const morph = (src, grow) => { const o = new Uint8Array(N); for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let hit = grow ? 0 : 1; for (let dy = -2; dy <= 2 && (grow ? !hit : hit); dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; const v = xx < 0 || yy < 0 || xx >= gw || yy >= gh ? 0 : src[yy * gw + xx]; if (grow && v) { hit = 1; break; } if (!grow && !v) { hit = 0; break; } } o[y * gw + x] = hit; } return o; };
  mask.set(morph(morph(mask, true), false));
  // largest connected component
  const lab = new Int32Array(N); let best = 0, bestId = 0, id = 0; const stack = [];
  for (let i = 0; i < N; i++) { if (!mask[i] || lab[i]) continue; id++; let n = 0; stack.push(i); lab[i] = id; while (stack.length) { const p = stack.pop(); n++; const x = p % gw, y = (p / gw) | 0; for (const q of [x > 0 ? p - 1 : -1, x < gw - 1 ? p + 1 : -1, y > 0 ? p - gw : -1, y < gh - 1 ? p + gw : -1]) if (q >= 0 && mask[q] && !lab[q]) { lab[q] = id; stack.push(q); } } if (n > best) { best = n; bestId = id; } }
  for (let i = 0; i < N; i++) mask[i] = lab[i] === bestId && bestId ? 1 : 0;
  // fill holes: anything not reachable from the border through empty cells is part of the object
  const out = new Uint8Array(N); const seen = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const x = i % gw, y = (i / gw) | 0; if ((x === 0 || y === 0 || x === gw - 1 || y === gh - 1) && !mask[i] && !seen[i]) { seen[i] = 1; stack.push(i); while (stack.length) { const p = stack.pop(); const px2 = p % gw, py = (p / gw) | 0; for (const q of [px2 > 0 ? p - 1 : -1, px2 < gw - 1 ? p + 1 : -1, py > 0 ? p - gw : -1, py < gh - 1 ? p + gw : -1]) if (q >= 0 && !mask[q] && !seen[q]) { seen[q] = 1; stack.push(q); } } } }
  let area = 0; for (let i = 0; i < N; i++) { out[i] = seen[i] ? 0 : 1; area += out[i]; }
  const frac = area / N;
  if (frac < 0.03) return { ok: false, reason: 'I could not find the item in the picture. A plain, single-color background works best.' };
  if (frac > 0.92) return { ok: false, reason: 'The item fills the whole picture, so I could not tell where it ends. Try a picture with some empty background around it.' };
  let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < N; i++) if (out[i]) { r += px[i * 4]; g += px[i * 4 + 1]; b += px[i * 4 + 2]; n++; }
  const hex = '#' + [r / n, g / n, b / n].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
  return { ok: true, gw, gh, mask: out, px, color: hex, fraction: frac };
}

// Distance (in cells) from each object cell to the nearest empty cell: two-pass chamfer.
function distanceField(mask, gw, gh) {
  const d = new Float32Array(gw * gh); for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 1e6 : 0;
  const at = (x, y) => (x < 0 || y < 0 || x >= gw || y >= gh ? 0 : d[y * gw + x]);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { if (!mask[y * gw + x]) continue; d[y * gw + x] = Math.min(d[y * gw + x], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.41, at(x + 1, y - 1) + 1.41); }
  for (let y = gh - 1; y >= 0; y--) for (let x = gw - 1; x >= 0; x--) { if (!mask[y * gw + x]) continue; d[y * gw + x] = Math.min(d[y * gw + x], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.41, at(x - 1, y + 1) + 1.41); }
  return d;
}

// Solid, watertight, outward-facing mesh in STL space. Image-up = +Z, the thickness runs along Y (centered), size = longest side in mm.
function reliefTriangles({ mask, gw, gh }, sizeMm = 80, thickness = 0.4) {
  let x0 = gw, x1 = 0, y0 = gh, y1 = 0; for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (mask[y * gw + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  const s = sizeMm / Math.max(x1 - x0, y1 - y0); const dist = distanceField(mask, gw, gh); let dmax = 1; for (const v of dist) if (v < 1e5) dmax = Math.max(dmax, v);
  const maxH = (Math.max(x1 - x0, y1 - y0) * s * thickness) / 2, minH = Math.min(1.2, maxH / 3);
  const cellH = (x, y) => { const v = dist[y * gw + x]; return minH + (maxH - minH) * Math.sqrt(Math.min(1, v / dmax)); };
  const inM = (x, y) => x >= 0 && y >= 0 && x < gw && y < gh && mask[y * gw + x] === 1;
  const vh = new Map(); const vkey = (i, j) => j * (gw + 1) + i;
  const heightAt = (i, j) => { const k = vkey(i, j); if (vh.has(k)) return vh.get(k); let sum = 0, n = 0; for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) if (inM(i + dx, j + dy)) { sum += cellH(i + dx, j + dy); n++; } const h = n ? sum / n : 0; vh.set(k, h); return h; };
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; const P = (i, j, sgn) => [(i - cx) * s, sgn * heightAt(i, j), (cy - j) * s];
  const tris = []; const add = (a, b, c) => tris.push([a, b, c]);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    if (!inM(x, y)) continue;
    // y axis of the picture points down, so look from +Y (front) with the picture's up as +Z: front faces have +Y normals
    const f00 = P(x, y, 1), f10 = P(x + 1, y, 1), f01 = P(x, y + 1, 1), f11 = P(x + 1, y + 1, 1), b00 = P(x, y, -1), b10 = P(x + 1, y, -1), b01 = P(x, y + 1, -1), b11 = P(x + 1, y + 1, -1);
    add(f00, f10, f11); add(f00, f11, f01);              // front
    add(b00, b11, b10); add(b00, b01, b11);              // back
    if (!inM(x, y - 1)) { add(f00, b00, b10); add(f00, b10, f10); }   // top wall (+Z)
    if (!inM(x, y + 1)) { add(f01, f11, b11); add(f01, b11, b01); }   // bottom wall
    if (!inM(x - 1, y)) { add(f00, f01, b01); add(f00, b01, b00); }   // left wall
    if (!inM(x + 1, y)) { add(f10, b10, b11); add(f10, b11, f11); }   // right wall
  }
  return tris;
}

// Fix winding if needed so that every face points outward (positive volume).
function orient(tris) {
  const vol = tris.reduce((acc, [a, b, c]) => acc + (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6, 0);
  return vol < 0 ? tris.map(([a, b, c]) => [a, c, b]) : tris;
}

// A clean product-style picture: the item cut out and centered on the store's dark backdrop.
function cutoutPicture(found, size = 640) {
  const { gw, gh, mask, px } = found; const rgb = Buffer.alloc(size * size * 3);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const d = Math.hypot(x / size - 0.5, y / size - 0.42) * 1.5, k = Math.max(0, 1 - d), o = (y * size + x) * 3; rgb[o] = 5 + 14 * k; rgb[o + 1] = 11 + 36 * k; rgb[o + 2] = 26 + 62 * k; }
  let x0 = gw, x1 = 0, y0 = gh, y1 = 0; for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (mask[y * gw + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  const sc = (size * 0.78) / Math.max(x1 - x0, y1 - y0), ox = size / 2 - ((x0 + x1) / 2) * sc, oy = size / 2 - ((y0 + y1) / 2) * sc;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const gx = Math.floor((x - ox) / sc), gy = Math.floor((y - oy) / sc); if (gx < 0 || gy < 0 || gx >= gw || gy >= gh || !mask[gy * gw + gx]) continue; const o = (y * size + x) * 3, q = (gy * gw + gx) * 4; rgb[o] = px[q]; rgb[o + 1] = px[q + 1]; rgb[o + 2] = px[q + 2]; }
  return encodePng(rgb, size, size);
}

function photoToModel(buf, { sizeMm = 80 } = {}) {
  const img = decode(buf); const found = findObject(img); if (!found.ok) return found;
  const tris = orient(reliefTriangles(found, sizeMm)); return { ...found, tris };
}
module.exports = { photoToModel, cutoutPicture, decode, findObject, hexRgb, reliefTriangles, orient };
