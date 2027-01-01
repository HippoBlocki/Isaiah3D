'use strict';
// Detailed organic models. The shape engine's primitive parts are blended smoothly (signed distance fields), extra
// shape-specific features are added or carved out (eyes, claws, windows, grooves...), a surface texture is applied,
// and the result is meshed with marching tetrahedra into a watertight, outward-facing triangle mesh.
// Standalone: no database, so it can run inside a worker thread.

const TIER = { low: 0, medium: 1, high: 2, ultra: 3, master: 4 };
const RES = [64, 112, 180, 224, 270];           // denser sampling for smoother contours and finer printable detail
const MASTER_MIN_PITCH = 0.1, MASTER_MAX_CELLS = 380;      // finest feature spacing (mm) and the most grid cells along the longest side at Master detail
const TEX = [0, 0.55, 1, 1.6, 2];             // surface texture strength

/* ---------- primitive distance functions (engine space, Y up) ---------- */
function dEllipsoid(x, y, z, p) {
  const px = x - p[1], py = y - p[2], pz = z - p[3], a = p[4], b = p[5], c = p[6];
  const k0 = Math.hypot(px / a, py / b, pz / c), k1 = Math.hypot(px / (a * a), py / (b * b), pz / (c * c));
  return k1 < 1e-9 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
}
function dBox(x, y, z, p) {
  const w = p[4], h = p[5], d = p[6], r = Math.min(w, h, d) * 0.18;
  const qx = Math.abs(x - p[1]) - (w / 2 - r), qy = Math.abs(y - p[2]) - (h / 2 - r), qz = Math.abs(z - p[3]) - (d / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
}
function dCyl(x, y, z, p) {
  const a = p[4], h = p[5], r = Math.min(a, h / 2) * 0.12; const dx = Math.hypot(x - p[1], z - p[3]) - (a - r), dy = Math.abs(y - p[2]) - (h / 2 - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}
function dCone(x, y, z, p) { // wide at the bottom, point at the top
  const r1 = p[4], r2 = 0.02, h = p[5] / 2; const qx = Math.hypot(x - p[1], z - p[3]), qy = y - p[2];
  const k1x = r2, k1y = h, k2x = r2 - r1, k2y = 2 * h; const cax = qx - Math.min(qx, qy < 0 ? r1 : r2), cay = Math.abs(qy) - h;
  const t = Math.max(0, Math.min(1, ((k1x - qx) * k2x + (k1y - qy) * k2y) / (k2x * k2x + k2y * k2y)));
  const cbx = qx - k1x + k2x * t, cby = qy - k1y + k2y * t; const s = cbx < 0 && cay < 0 ? -1 : 1;
  return s * Math.sqrt(Math.min(cax * cax + cay * cay, cbx * cbx + cby * cby));
}
function dTaper(x, y, z, p) { // tapered capsule: p = [k, ax,ay,az, bx,by,bz, r1, r2]  (round cone: limbs, horns, claws, tails, bones)
  const ax = p[1], ay = p[2], az = p[3], bx = p[4] - ax, by = p[5] - ay, bz = p[6] - az, r1 = p[7], r2 = p[8];
  const px = x - ax, py = y - ay, pz = z - az; const l2 = bx * bx + by * by + bz * bz || 1e-9; const rr = r1 - r2; const a2 = l2 - rr * rr; const il2 = 1 / l2;
  const yy = px * bx + py * by + pz * bz; const zz = yy - l2;
  const cx = px * l2 - bx * yy, cy = py * l2 - by * yy, cz = pz * l2 - bz * yy; const x2 = cx * cx + cy * cy + cz * cz; const y2 = yy * yy * l2, z2 = zz * zz * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
}
function dSlab(x, y, z, p) { // thin triangular plate (wing membrane): p = [w, a(3), b(3), c(3), thickness]
  const ax = p[1], ay = p[2], az = p[3], bax = p[4] - ax, bay = p[5] - ay, baz = p[6] - az;
  const cbx = p[7] - p[4], cby = p[8] - p[5], cbz = p[9] - p[6], acx = ax - p[7], acy = ay - p[8], acz = az - p[9];
  const pax = x - ax, pay = y - ay, paz = z - az, pbx = x - p[4], pby = y - p[5], pbz = z - p[6], pcx = x - p[7], pcy = y - p[8], pcz = z - p[9];
  const nx = bay * acz - baz * acy, ny = baz * acx - bax * acz, nz = bax * acy - bay * acx;
  const sg = (ux, uy, uz, vx, vy, vz) => Math.sign((uy * nz - uz * ny) * vx + (uz * nx - ux * nz) * vy + (ux * ny - uy * nx) * vz);
  const seg = (ex, ey, ez, qx, qy, qz) => { const t = Math.max(0, Math.min(1, (ex * qx + ey * qy + ez * qz) / (ex * ex + ey * ey + ez * ez || 1e-9))); const dx = ex * t - qx, dy = ey * t - qy, dz = ez * t - qz; return dx * dx + dy * dy + dz * dz; };
  let d2; if (sg(bax, bay, baz, pax, pay, paz) + sg(cbx, cby, cbz, pbx, pby, pbz) + sg(acx, acy, acz, pcx, pcy, pcz) < 2) d2 = Math.min(seg(bax, bay, baz, pax, pay, paz), seg(cbx, cby, cbz, pbx, pby, pbz), seg(acx, acy, acz, pcx, pcy, pcz));
  else { const dn = nx * pax + ny * pay + nz * paz; d2 = dn * dn / (nx * nx + ny * ny + nz * nz || 1e-9); }
  return Math.sqrt(d2) - p[10] / 2;
}
const FN = { s: dEllipsoid, b: dBox, c: dCyl, n: dCone, k: dTaper, w: dSlab };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

/* ---------- shape-specific details, in the base (unscaled) coordinates of the shape engine ----------
   [minimum tier, 'a' add | 's' subtract, part]  tier: 1 medium, 2 high, 3 ultra */
const E = (t, op, part) => [t, op, part];
/* ---------- the detailed dragon (anatomy built from tapered limbs, bones, membranes, teeth, horns, claws, plates) ----------
   base units; +x = nose, +y = up, +z = sideways. Tier 1 medium, 2 high, 3 ultra, 4 master. */
function dragonExtras(add0, cut0) {
  // Section transform: positions scaled by g about c, sizes/radii scaled by rg. Lets each body part be made sturdier without re-typing it.
  let X = { c: [0, 0, 0], g: 1, rg: 1 };
  const tr = (kind, p) => {
    const q = p.slice(), P = (i) => { const v = [q[i], q[i + 1], q[i + 2]]; for (let k = 0; k < 3; k++) q[i + k] = X.c[k] + (v[k] - X.c[k]) * X.g; };
    if (kind === 'k') { P(0); P(3); q[6] *= X.rg; q[7] *= X.rg; }
    else if (kind === 'w') { P(0); P(3); P(6); q[9] *= X.rg; }
    else { P(0); for (let i = 3; i < q.length; i++) q[i] *= X.rg; }
    return q;
  };
  const add = (t, kind, ...p) => add0(t, kind, ...tr(kind, p)), cut = (t, kind, ...p) => cut0(t, kind, ...tr(kind, p));
  const sec = (c, g, rg) => { X = { c, g, rg }; };
  const K = (t, a, b, r1, r2) => add(t, 'k', a[0], a[1], a[2], b[0], b[1], b[2], r1, r2);
  const chain = (t, pts) => { for (let i = 0; i + 1 < pts.length; i++) K(t, pts[i], pts[i + 1], pts[i][3], pts[i + 1][3]); };
  const lerp = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
  sec([0, 0, 0], 1, 1); add(1, 'b', -11, 5.5, 12, 106, 3, 80); add(3, 'b', -11, 7.2, 12, 98, 0.9, 72); // stepped plinth, sized to the dragon
  // body
  sec([0, 0, 0], 1, 1.18); add(1, 's', 10, 36, 0, 20, 18, 15); add(2, 's', -14, 28, 0, 16, 14, 14);
  // neck (S curve), head
  sec([0, 0, 0], 1, 1.3);
  const neck = [[16, 44, 0, 11.5], [23, 56, 0, 10], [27, 68, 0, 9], [27, 79, 0, 8.4], [32, 87, 0, 7.8]]; chain(1, neck);
  sec([30, 86, 0], 1.28, 1.28);
  add(1, 's', 38.5, 90.5, 0, 11.5, 7.8, 7.8);
  K(1, [41, 89.4, 0], [55, 86.6, 0], 5.8, 3.5);            // snout
  K(1, [40, 84.8, 0], [54, 83, 0], 4.3, 2.6);        // lower jaw
  add(2, 's', 55.5, 86.8, 0, 2.6, 2.1, 3.5);              // nose pad
  cut(2, 'b', 51, 85.3, 0, 16, 0.9, 11);                    // mouth line
  for (const z of [-1, 1]) {
    cut(2, 's', 45, 93.2, 6.2 * z, 1.7, 1.7, 1.7); add(3, 's', 44.7, 93.1, 5.7 * z, 1.25, 1.25, 1.25);      // eye socket + eyeball
    K(2, [49, 96.2, 5.2 * z], [38, 97.2, 6.6 * z], 1.3, 1.8);                                                    // brow ridge
    cut(3, 's', 56, 87.5, 1.5 * z, 0.8, 0.8, 0.8);                                                          // nostrils
    chain(1, [[36, 96, 4.8 * z, 3], [28, 100, 7 * z, 2.2], [19, 100.5, 8.8 * z, 1.3], [9, 97, 9.8 * z, 0.3]]);   // main horns
    K(2, [37, 90.5, 7.4 * z], [30, 90, 13.5 * z], 1.6, 0.3);                                                       // cheek horns
    for (let i = 0; i < 5; i++) K(3, [33 - i * 1.6, 91 - i * 2.2, 6.6 * z], [25 - i * 2.4, 89.5 - i * 3.4, (12 + i * 0.9) * z], 1.4, 0.2);   // frill spikes
    K(3, [47, 82.8, 1.6 * z], [42.5, 75.5, 3.2 * z], 0.9, 0.15);                                                    // chin whiskers
    for (let i = 0; i < 6; i++) { const x = 43.5 + i * 1.9, zz = (3.5 - i * 0.28) * z; K(2, [x, 86, zz], [x + 0.25, 83.1 - (i === 0 ? 0.6 : 0), zz], 0.85, 0.1); if (i % 2 === 0) K(3, [x + 0.8, 84.4, zz * 0.9], [x + 0.9, 87.2, zz * 0.9], 0.7, 0.1); } // fangs/teeth
    // front leg
    sec([0, 0, 14 * z], 1, 1.3);
    const fz = 14.5 * z; chain(1, [[10, 31, 13.5 * z, 6.4], [14.5, 19, fz, 4.8], [19, 8.5, fz, 3.5]]); add(1, 's', 22.5, 6.4, fz, 6.5, 2.4, 4.6);
    for (const dz of [-3.3, 0, 3.3]) { K(1, [25, 6.4, fz + dz], [30.5, 5.6, fz + dz * 1.15], 1.9, 1.1); K(2, [30.2, 5.6, fz + dz * 1.15], [33.8, 3.4, fz + dz * 1.2], 1.1, 0.12); }
    add(3, 's', 15.5, 20.5, fz + 0.4 * z, 3.6, 3.0, 3.6); // elbow
    // rear leg
    sec([0, 0, 15 * z], 1, 1.3);
    const rz = 16.8 * z; add(1, 's', -12, 30, 15 * z, 13, 15, 8.5); chain(1, [[-12, 32, 15.5 * z, 8], [-5.5, 19, rz, 5.2], [-12, 8.8, rz, 3.6]]); add(1, 's', -6.5, 6.4, rz, 7.2, 2.4, 4.6);
    for (const dz of [-3.3, 0, 3.3]) { K(1, [-3, 6.4, rz + dz], [2.5, 5.6, rz + dz * 1.15], 1.9, 1.1); K(2, [2.2, 5.6, rz + dz * 1.15], [5.8, 3.4, rz + dz * 1.2], 1.1, 0.12); }
    // wings: arm bones, finger bones, membrane
    sec([0, 0, 0], 1, 1.25);
    const S = [-4, 48, 12 * z], E = [-10, 64, 22 * z], W = [-3, 80, 34 * z];
    const T2 = [-12, 92, 48 * z], T3 = [-30, 80, 50 * z], T4 = [-38, 62, 42 * z], T5 = [-30, 46, 26 * z], R = [-17, 40, 12 * z];
    K(1, S, E, 4.2, 2.9); K(1, E, W, 2.9, 2.4);
    for (const T of [T2, T3, T4, T5]) K(1, W, T, 1.9, 0.5);
    K(1, T5, R, 0.9, 1.2);
    chain(2, [[W[0], W[1], W[2], 2.1], [8, 91, 39 * z, 1.5], [12, 97, 41 * z, 0.4]]);   // thumb hook
    const th = 1.7; for (const tri of [[W, T2, T3], [W, T3, T4], [W, T4, T5], [W, T5, R], [W, R, S], [S, E, W]]) add(1, 'w', ...tri[0], ...tri[1], ...tri[2], th);
    for (const [A, B] of [[T2, T3], [T3, T4], [T4, T5], [T5, R]]) { const m = lerp(A, B, 0.5), dx = m[0] - W[0], dy = m[1] - W[1], dz = m[2] - W[2], L = Math.hypot(dx, dy, dz); cut(2, 's', m[0] + dx / L * 3.4, m[1] + dy / L * 3.4, m[2] + dz / L * 3.4, 8.2, 8.2, 8.2); } // scalloped edge
    for (let i = 0; i < 4; i++) { const a = lerp(S, E, i / 4); K(3, [a[0] - 1, a[1], a[2]], [a[0] - 2.5, a[1] + 5, a[2] + 3 * z], 1.2, 0.2); }
    for (let i = 1; i < 3; i++) for (const T of [T3, T4]) { const m = lerp(W, T, i / 3); K(4, [m[0], m[1] + 0.9, m[2]], [m[0] - 0.4, m[1] + 2.4, m[2]], 0.8, 0.2); } // finger knuckle bumps
  }
  // tail with spade
  sec([0, 0, 0], 1, 1.28);
  const tail = [[-24, 26, 0, 10], [-36, 22, 2, 8.6], [-48, 15, 8, 7.2], [-56, 10.5, 20, 6], [-52, 8.6, 34, 5], [-38, 8, 41, 4.2], [-22, 7.6, 38, 3.2], [-12, 7.4, 30, 2.4], [-7.5, 7.6, 22, 1.8]]; chain(1, tail);
  add(1, 's', -6, 8, 16, 3.2, 1.3, 4.8);
  K(2, [-6, 8, 20], [-10.8, 8, 24.5], 1, 0.1); K(2, [-6, 8, 20], [-1.6, 8, 24.8], 1, 0.1);
  // dorsal spines: back, neck, tail
  sec([0, 0, 0], 1, 1.15);
  for (let x = -22; x <= 16; x += 6) { const yt = 30 + 20 * Math.sqrt(Math.max(0, 1 - (x / 28) ** 2)); K(1, [x, yt - 1.8, 0], [x - 2, yt + 5.5, 0], 2.1, 0.2); }
  for (let i = 0; i < neck.length - 1; i++) { const n = neck[i]; K(2, [n[0] - n[3] * 0.85, n[1] + 0.5, 0], [n[0] - n[3] * 0.85 - 3.2, n[1] + 5, 0], 1.7, 0.2); }
  for (let i = 0; i < tail.length - 1; i++) for (const f of [0, 0.5]) { const n = lerp(tail[i], tail[i + 1], f); K(i % 2 ? 3 : 2, [n[0], n[1] + n[3] * 0.8, n[2]], [n[0] - 0.8, n[1] + n[3] * 0.8 + 4.2, n[2]], 1.4, 0.15); }
  // belly + throat plates
  sec([0, 0, 0], 1, 1);
  for (let x = -20; x <= 18; x += 4.2) add(3, 's', x, 11.6, 0, 2.3, 1.4, 11.5 * Math.sqrt(Math.max(0.2, 1 - (x / 30) ** 2)));
  for (let i = 0; i < 9; i++) { const n = lerp(neck[Math.min(3, Math.floor(i / 2.25))], neck[Math.min(4, Math.floor(i / 2.25) + 1)], (i / 2.25) % 1); add(3, 's', n[0] + n[3] * 0.88, n[1], 0, 1.3, 1.25, n[3] * 0.62); }
  // plate rows down the chest
  for (let i = 0; i < 4; i++) add(4, 's', 26.6 - i * 0.3, 30 + i * 3.2 - 6, 0, 1.4, 1.5, 11 - i);
}


/* ---------- the detailed boat: a classic cabin launch (round-bilge hull, sheer line, trunk cabin, wheelhouse with windows,
   portholes, rubrail, painted stripes, mast, flag, hatch, cleats, display cradle). base units: +x = bow, +y up, +z sideways. ---------- */
function boatExtras(add0, cut0) {
  const add = (t, kind, ...p) => add0(t, kind, ...p), cut = (t, kind, ...p) => cut0(t, kind, ...p);
  const K = (t, a, b, r1, r2) => add(t, 'k', a[0], a[1], a[2], b[0], b[1], b[2], r1, r2);
  const KC = (t, a, b, r1, r2) => cut(t, 'k', a[0], a[1], a[2], b[0], b[1], b[2], r1, r2);
  const deck = (x) => 6 + 8 * Math.pow(Math.max(0, (x + 60) / 120), 1.5);                       // sheer: low at the stern, high at the bow
  const beam = (x) => (x <= -14 ? 22 - 7 * Math.pow((-14 - x) / 44, 2) : 22 * Math.pow(Math.max(0, 1 - Math.pow((x + 14) / 74, 1.7)), 0.62)); // half-width
  const DEPTH = 14.5;
  // hull: stations of lower ellipsoids + a flat-topped topsides box, blended
  for (let x = -60; x <= 60.01; x += 1.2) {
    const w = Math.max(0.8, beam(x)), dk = deck(x);
    add(1, 's', x, dk - 7, 0, 5, DEPTH - 7, w * 0.99);
    add(1, 'b', x, dk - 4.4, 0, 2.6, 8.8, w * 1.97);
  }
  add(1, 's', 60.5, 11, 0, 2.6, 12, 1.4);                                                       // stem
  cut(1, 'b', -72.5, 0, 0, 20, 80, 80);                                                          // flat transom
  // stern transom bench, cockpit well
  add(1, 'b', -57, deck(-57) + 2.6, 0, 5, 5, 24);
  cut(1, 'b', -46, deck(-46) - 1, 0, 24, 5.4, 22.5);
  add(2, 'b', -34, deck(-34) + 0.6, 12.2, 3.2, 3.2, 3); add(2, 'b', -34, deck(-34) + 0.6, -12.2, 3.2, 3.2, 3);
  // forward trunk cabin
  for (const z of [-1, 1]) add(1, 'b', 6, deck(6) + 3.4, 13 * z, 64, 6.8, 5.4);
  add(1, 'b', 6, deck(6) + 4.6, 0, 64, 7.2, 24);
  add(1, 'b', 36, deck(36) + 2.6, 0, 12, 5, 19);                                                // forward slope of the trunk
  // wheelhouse, roof overhang
  add(1, 'b', -24, deck(-24) + 10.5, 0, 28, 13, 25);
  add(1, 'b', -22, deck(-22) + 18, 0, 38, 2.4, 29); add(3, 'b', -22, deck(-22) + 19.5, 0, 35, 0.8, 26);
  // windows: recessed panes (side, front, back, windshield) left with raised frames
  for (const z of [-1, 1]) {
    cut(1, 'b', -24, deck(-24) + 11, 12.4 * z, 15, 7.4, 2.6); cut(2, 'b', -35, deck(-35) + 11, 12.4 * z, 4, 7.4, 2.6); cut(2, 'b', -13.2, deck(-13.2) + 11, 12.4 * z, 4, 7.4, 2.6);
    add(3, 'b', -24, deck(-24) + 11, 12.8 * z, 0.9, 7.2, 0.8); add(3, 'b', -29.5, deck(-29.5) + 11, 12.8 * z, 0.9, 7.2, 0.8);
    cut(2, 'b', -9.8, deck(-10) + 10.5, 6.4 * z, 1.6, 7, 8);                                  // windscreen panes
  }
  cut(2, 'b', -37.6, deck(-37) + 11, 0, 1.8, 7.4, 18);
  // portholes on the trunk
  for (const x of [-2, 22]) for (const z of [-1, 1]) { cut(2, 's', x, deck(x) + 4.8, 15.4 * z, 3.0, 3.0, 2.2); add(3, 's', x, deck(x) + 4.8, 14.6 * z, 2.1, 2.1, 1.2); }
  // rubrail along the sheer, painted waterline and boot stripe grooves
  let prev = null, prevL = null, prevB = null;
  for (let x = -58; x <= 58; x += 4) {
    const w = Math.max(0.8, beam(x)), dk = deck(x), P = [x, dk - 0.6, w * 0.99];
    const L = [x, dk - 5.2, w * Math.sqrt(Math.max(0, 1 - Math.pow(((dk - 5.2) - (dk - 5.5)) / (DEPTH - 5), 2))) * 0.99];
    const yb = dk - 11.5, B = [x, yb, w * 0.985 * Math.sqrt(Math.max(0.02, 1 - Math.pow((yb - (dk - 5.5)) / (DEPTH - 5), 2)))];
    if (prev) { for (const z of [-1, 1]) { K(2, [prev[0], prev[1], prev[2] * z], [P[0], P[1], P[2] * z], 1.0, 1.0); KC(3, [prevL[0], prevL[1] - 3.4, prevL[2] * z], [L[0], L[1] - 3.4, L[2] * z], 0.45, 0.45); KC(3, [prevB[0], prevB[1], prevB[2] * z], [B[0], B[1], B[2] * z], 0.55, 0.55); } }
    prev = P; prevL = L; prevB = B;
  }
  // mast + antenna, flag, hatch, cleats, bow line, handrails, vents
  K(2, [-14, deck(-14) + 19, 0], [-14, deck(-14) + 44, 0], 0.85, 0.5); add(3, 's', -14, deck(-14) + 44.5, 0, 1.2, 1.2, 1.2);
  K(2, [-60, deck(-60) + 5, 0], [-60, deck(-60) + 25, 0], 0.6, 0.45); add(2, 'w', -60, deck(-60) + 25, 0, -60, deck(-60) + 17, 0, -74, deck(-60) + 22, 0, 0.5);
  cut(3, 'b', 38.5, deck(38.5) + 6.4, 0, 13, 0.7, 11); add(3, 'b', 38.5, deck(38.5) + 6.6, 0, 11.5, 0.8, 9.5);
  for (const x of [-52, 6, 40]) for (const z of [-1, 1]) add(3, 'b', x, deck(x) + 1.8, (Math.max(0.8, beam(x)) - 2.6) * z, 3.2, 1.6, 1.4);
  for (const z of [-1, 1]) { K(2, [-34, deck(-34) + 20.4, 13.5 * z], [-9, deck(-9) + 20.4, 13.5 * z], 0.5, 0.5); K(2, [8 + 24, deck(32) + 10.4, 6.5 * z], [8 - 22, deck(-14) + 10.8, 6.5 * z], 0.5, 0.5); }
  add(3, 'c', 52, deck(52) + 1.2, 0, 1.4, 2.4);                                                 // samson post
  add(3, 's', 12, deck(12) + 12.6, 0, 3.4, 1.8, 3.4); add(4, 'c', 12, deck(12) + 14.2, 0, 2.4, 1.2);
  // bow anchor line (rope hanging over the stem)
  K(4, [58.5, deck(58) + 0.8, 0], [61.2, deck(60) - 4, 0.9], 0.6, 0.6); K(4, [61.2, deck(60) - 4, 0.9], [60.2, deck(60) - 12, 0], 0.6, 0.6);
  // display cradle so it prints upright (two supports on a base)
  add(1, 'b', -4, -17.5, 0, 108, 3.2, 34); add(3, 'b', -4, -15.4, 0, 104, 1, 30);
  for (const x of [-30, 24]) add(1, 'b', x, -8, 0, 9, 14, 24);
  add(2, 'b', -50, -9, 0, 2.2, 7, 6);                                                           // rudder skeg
}

function extras(shape) {
  const L = [];
  const add = (t, ...p) => L.push(E(t, 'a', p)), cut = (t, ...p) => L.push(E(t, 's', p));
  // Scratch models already contain all geometry generated from the customer's
  // words. Do not append the generic figurine extras (arms, torso, feet, etc.).
  if (shape === 'scratch') return L;
  if (shape === 'boat') { boatExtras(add, cut); return L; }
  if (shape === 'dragon') { dragonExtras(add, cut);
  } else if (shape === 'animal') {
    for (const z of [-1, 1]) {
      add(1, 's', 35.2, 41, 5 * z, 2, 2.4, 1.7); cut(2, 'n', 31.8, 51.5, 7 * z, 2.4, 6); cut(3, 's', 38.5, 41.4, 5 * z, 0.7, 0.9, 0.5);
      for (let i = 0; i < 3; i++) { add(2, 's', 18.8, 1.8, 8 * z + (i - 1) * 2.2, 1.7, 1.7, 1.4); add(2, 's', -9.2, 1.8, 8 * z + (i - 1) * 2.2, 1.7, 1.7, 1.4); }
      for (let i = 0; i < 3; i++) add(3, 's', 35.6, 34 + i * 1.6, 3.6 * z + 0, 0.5, 0.5, 0.5);
    }
    add(1, 's', 33, 35, 0, 6.5, 4.8, 6); add(1, 's', 37.2, 37, 0, 2.4, 1.8, 2.6); cut(2, 'b', 37, 33.8, 0, 1.6, 0.8, 8); add(1, 's', 18, 26, 0, 6, 8, 9);
    add(2, 's', -26, 51, 0, 4.2, 3.2, 4.2); add(3, 's', -26, 54, 0, 2.5, 2.5, 2.5);
  } else if (shape === 'robot') {
    for (const x of [-1, 1]) {
      cut(1, 's', 6 * x, 68, 12, 4.6, 4.6, 3); add(1, 's', 6 * x, 68, 11.4, 3, 3, 2.2); add(2, 's', 24 * x, 53, 0, 5.6, 5.6, 5.6); add(2, 's', 24 * x, 21, 0, 5.6, 5, 5.6);
      add(1, 'b', 10 * x, 1.5, 4, 10, 3, 16); add(2, 's', 5 * x, 43, 12.2, 2.2, 2.2, 1.3); add(3, 's', 15 * x, 52, 12.4, 1.1, 1.1, 0.8); add(3, 's', 15 * x, 22, 12.4, 1.1, 1.1, 0.8);
      add(3, 'b', 24 * x, 38, 5.6, 6, 3, 1.4); add(3, 'b', 24 * x, 30, 5.6, 6, 3, 1.4);
    }
    add(1, 's', 0, 89, 0, 3.4, 3.4, 3.4); add(1, 'c', 0, 57, 0, 5, 5); cut(1, 'b', 0, 60, 11.6, 12, 1.8, 3);
    for (let i = -2; i <= 2; i++) cut(2, 'b', i * 2.2, 60, 11.2, 0.9, 3.6, 3);
    cut(2, 'b', 0, 40, 12.2, 18, 14, 1.6); add(2, 'b', 0, 36, 11.8, 12, 5, 1.2); add(3, 'b', 0, 45, 12, 12, 1.6, 1);
    for (let i = 0; i < 3; i++) add(3, 's', -3 + i * 3, 31, 12.4, 0.9, 0.9, 0.7);
  } else if (shape === 'vase') {
    cut(1, 's', 0, 35, 0, 23, 29, 23); cut(1, 'c', 0, 73, 0, 8.6, 30); add(1, 'c', 0, 78.6, 0, 13.8, 3); add(1, 'c', 0, 1, 0, 24, 2); add(2, 'c', 0, 60.5, 0, 13.4, 2.2); add(3, 'c', 0, 17, 0, 18, 1.5);
  } else if (shape === 'keychain') {
    cut(1, 'c', -30, 2, 0, 4.2, 20); add(1, 'b', 0, 4.8, 13.6, 48, 1.4, 1.6); add(1, 'b', 0, 4.8, -13.6, 48, 1.4, 1.6); add(1, 'b', 24.2, 4.8, 0, 1.6, 1.4, 27); add(1, 'b', -24.2, 4.8, 0, 1.6, 1.4, 27);
    add(2, 'c', -30, 3.6, 0, 11, 1.2); add(3, 'b', 5, 7.8, 0, 32, 1.2, 12);
  } else if (shape === 'tower') {
    add(1, 'c', 0, 64, 0, 24, 3); cut(1, 'b', 0, 42, 20.5, 4.4, 9, 5); cut(1, 'b', 20.5, 42, 0, 5, 9, 4.4); cut(1, 'b', -20.5, 42, 0, 5, 9, 4.4); cut(1, 'b', 0, 42, -20.5, 4.4, 9, 5);
    cut(1, 'b', 0, 11, 26.5, 7, 11, 3); cut(2, 's', 0, 16.5, 26.5, 3.5, 3.5, 1.5); add(1, 'c', 0, 90, 0, 0.7, 10); add(2, 'b', 3.4, 93, 0, 6, 3.5, 0.6); add(2, 'b', 0, 2, 30, 16, 4, 8);
    cut(2, 'b', 0, 26, 20.5, 3.4, 7, 5); cut(2, 'b', 20.5, 26, 0, 4, 7, 3.4); cut(2, 'b', -20.5, 26, 0, 4, 7, 3.4); cut(2, 'b', 0, 26, -20.5, 3.4, 7, 5);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; add(3, 'b', Math.cos(a) * 21.5, 66.5, Math.sin(a) * 21.5, 5, 5, 5); }
  } else if (shape === 'car') {
    for (const z of [-1, 1]) {
      add(1, 's', 22, 7, 15.9 * z, 7.7, 7.7, 3.4); add(1, 's', -22, 7, 15.9 * z, 7.7, 7.7, 3.4); add(2, 's', 22, 7, 18.4 * z, 4.2, 4.2, 1); add(2, 's', -22, 7, 18.4 * z, 4.2, 4.2, 1);
      cut(1, 'b', -5, 25, 13.1 * z, 28, 6.5, 2.4); add(1, 's', 35, 13, 9 * z, 2.4, 2.4, 2.4); add(2, 's', -35, 13, 9 * z, 1.6, 2.2, 2.2); cut(2, 'b', -6, 13, 15.2 * z, 0.8, 9, 1.4); cut(3, 'b', 8, 13, 15.2 * z, 0.8, 9, 1.4);
      add(3, 'b', -33, 27.5, 10 * z, 2, 7, 2); add(3, 's', 22, 7, 19.6 * z, 1.4, 1.4, 0.6); add(3, 's', -22, 7, 19.6 * z, 1.4, 1.4, 0.6);
    }
    add(1, 'b', 36, 6.4, 0, 3, 3, 26); add(1, 'b', -36, 6.4, 0, 3, 3, 26); cut(1, 'b', 35.8, 11, 0, 1.2, 4, 12); cut(2, 'b', 12, 25.5, 0, 3, 6, 28); add(2, 'b', -34, 31, 0, 6, 1.6, 26);
    for (let i = -2; i <= 2; i++) cut(3, 'b', 36, 11 + i * 0.1, i * 2.2, 1.6, 3.2, 0.7);
  } else if (shape === 'rocket') {
    for (const [dx, dz] of [[0, 1], [1, 0]]) { cut(1, 's', dx * 12, 52, dz * 12, 4.5, 4.5, 2.8); add(1, 's', dx * 11, 52, dz * 11, 3.6, 3.6, 2); cut(2, 's', dx * 12, 38, dz * 12, 3.8, 3.8, 2.4); add(2, 's', dx * 11, 38, dz * 11, 3, 3, 1.7); }
    add(1, 'c', 0, 30, 0, 12.7, 2.4); add(1, 'c', 0, 64, 0, 12.7, 2.4); add(1, 'c', 0, 7, 0, 6, 6); add(1, 'n', 0, 4, 0, 7.5, 8); cut(2, 's', 0, 1.5, 0, 4.2, 3, 4.2);
    add(2, 'c', 0, 12.5, 0, 12.7, 1.6); add(3, 's', 0, 83, 0, 1.6, 2, 1.6);
    for (const [x, z] of [[-14, 0], [14, 0], [0, 14], [0, -14]]) add(3, 's', x * 0.95, 21, z * 0.95, 1.6, 1.6, 1.6);
  } else if (shape === 'stand') {
    cut(1, 'b', 0, 20, -15, 13, 14, 8); for (let i = 0; i < 4; i++) cut(2, 'b', 0, 6.1, -8 + i * 6, 50, 0.9, 1.3);
    for (let i = -3; i <= 3; i++) add(2, 'b', i * 8, 25, -18.4, 1.4, 34, 1.5); add(3, 'b', 0, 45.4, -15, 60, 1.6, 7); cut(3, 'b', 0, 14, 15, 18, 6, 7);
  } else {
    for (const x of [-1, 1]) { add(1, 's', 5 * x, 62, 11.5, 2.2, 2.6, 1.8); add(1, 's', 23 * x, 28, 0, 5, 14, 5); add(1, 's', 23 * x, 14, 0, 4.5, 4.5, 4.5); add(2, 's', 14 * x, 60, 0, 2.2, 4, 2.2); add(2, 's', 8 * x, 5, 6, 6, 3.5, 9); }
    add(1, 's', 0, 58, 13, 1.4, 1.4, 1.4); add(2, 's', 0, 66, -1.5, 13.8, 10, 12.8); add(2, 'c', 0, 49, 0, 9, 3); for (const y of [34, 26, 18]) add(3, 's', 0, y, 17.5, 1.5, 1.5, 1);
    cut(3, 'b', 0, 56, 13, 5, 0.8, 2);
  }
  return L;
}

/* ---------- cellular (Worley) scale pattern: irregular, reptile-like scales separated by fine grooves ---------- */
const hash3 = (x, y, z) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 ^ 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
function worleyEdge(x, y, z) { // returns 0 on a scale's face, up to 1 in the groove between two scales
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z); let f1 = 9, f2 = 9;
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
    const cx = ix + a, cy = iy + b, cz = iz + c; const px = cx + 0.15 + 0.7 * hash3(cx, cy, cz), py = cy + 0.15 + 0.7 * hash3(cx + 91, cy, cz), pz = cz + 0.15 + 0.7 * hash3(cx, cy + 57, cz);
    const d = Math.hypot(x - px, y - py, z - pz); if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  }
  const e = f2 - f1; const t = Math.min(1, e / 0.14); return 1 - t * t * (3 - 2 * t);
}

/* ---------- surface texture, scaled to the model ---------- */
function textureFor(shape, unit, tier, bb, profile = null, meshStep = unit / RES[tier]) {
  if (!TEX[tier]) return null; const amp = TEX[tier] * unit * 0.0032, cell = unit * 0.06; const f = (Math.PI * 2) / cell;
  const groove = (u) => Math.max(0, 1 - Math.min(u, 1 - u) / 0.05);
  const fr = (v) => v - Math.floor(v);
  if (shape === 'scratch' && profile && typeof profile === 'object') {
    const subject = Array.isArray(profile.subjectProfiles) ? (profile.subjectProfiles[0] || {}) : {};
    const arch = String(subject.arch || profile.arch || '').toLowerCase();
    const species = String(subject.species || subject.word || profile.subject || '').toLowerCase();
    const kind = String(subject.kind || '').toLowerCase();
    let style = '';
    if (['fish', 'serpent', 'insect'].includes(arch) || (arch === 'quad' && /dragon|crocodile|alligator|turtle|lizard|snake|komodo/.test(species))) style = 'scales';
    else if (arch === 'quad') style = 'fur';
    else if (arch === 'bird') style = 'feathers';
    else if (arch === 'vehicle' || arch === 'craft' || (arch === 'object' && /phone|laptop|camera|binoculars|compass|flashlight/.test(kind))) style = 'panels';
    else if (arch === 'building') style = 'masonry';
    else if (arch === 'furniture' || arch === 'vessel') style = 'wood';
    else if (arch === 'plant') style = 'bark';
    else if (arch === 'food') style = 'food';
    else if (arch === 'vessel2' || arch === 'container') style = 'ceramic';
    if (style) {
      const unitCell = Math.max(unit * 0.034, meshStep * 4.5);
      const sf = (Math.PI * 2) / unitCell;
      const a = Math.min(0.42, Math.max(meshStep * 0.22, amp * 0.72));
      const bm = bb ? bb.mn : [0, 0, 0];
      const seam = (v, pitch, offset = 0) => groove(fr(v / pitch + offset));
      return (x, y, z) => {
        const X = x - bm[0], Y = y - bm[1], Z = z - bm[2];
        if (style === 'scales') {
          const stagger = Math.floor(Y / unitCell) % 2 ? 0.5 : 0;
          const u = Math.sin((X / unitCell + stagger) * Math.PI * 2);
          const v = Math.sin((Y / unitCell * 0.86) * Math.PI * 2);
          const w = Math.sin((Z / unitCell + stagger * 0.5) * Math.PI * 2);
          return a * 0.72 * (u * v * 0.68 + v * w * 0.32);
        }
        if (style === 'fur') {
          const fibers = Math.sin((X + Math.sin(Z * sf * 0.38) * unitCell * 0.16) * sf * 1.25 + Math.sin(Y * sf * 0.24));
          return a * 0.42 * (fibers * 0.78 + Math.sin(Y * sf * 0.46 + Z * sf * 0.12) * 0.22);
        }
        if (style === 'feathers') {
          const vane = Math.sin((X + Math.sin(Y * sf * 0.42) * unitCell * 0.2) * sf * 1.05);
          return a * 0.48 * (vane * Math.cos(Y * sf * 0.35) + Math.sin(Z * sf * 0.38) * 0.18);
        }
        if (style === 'panels') return a * 0.72 * (seam(X, unitCell * 2.5) + seam(Y, unitCell * 3.2) * 0.55);
        if (style === 'masonry') {
          const row = Math.floor(Y / (unitCell * 1.45));
          return a * 0.68 * (seam(Y, unitCell * 1.45) * 0.55 + seam(X, unitCell * 2.5, (row % 2) * 0.5));
        }
        if (style === 'wood') {
          const grain = Math.sin((Z + Math.sin(Y * sf * 0.22) * unitCell * 0.13) * sf * 1.55 + Math.sin(X * sf * 0.2) * 0.25);
          return a * 0.4 * (grain * 0.85 + Math.sin(Y * sf * 0.16) * 0.15);
        }
        if (style === 'bark') return a * 0.5 * (Math.sin(X * sf * 0.72 + Math.sin(Z * sf * 0.36) * 0.45) * 0.8 + Math.sin(Y * sf * 0.3 + X * sf * 0.17) * 0.2);
        if (style === 'food') return a * 0.32 * Math.sin(X * sf * 0.82) * Math.sin(Y * sf * 0.76) * Math.sin(Z * sf * 0.7);
        return a * 0.28 * Math.sin(Math.atan2(Z, X) * 14);
      };
    }
  }
  switch (shape) {
    case 'dragon': { const cs = unit * 0.021, ics = 1 / cs; const scales = (x, y, z) => worleyEdge(x * ics, y * ics, z * ics); const k = unit / 130, bm = bb ? bb.mn : [0, 0, 0]; const g = (a) => Math.max(0, 1 - Math.min(fr(a), 1 - fr(a)) / 0.1); const P = 5.2; return (x, y, z) => { const xb = (x - bm[0]) / k - 65, yb = (y - bm[1]) / k, zb = (z - bm[2]) / k - 50; const m = Math.max(0, Math.min(1, (82 - yb) / 4)) * Math.max(0, Math.min(1, (yb - 9.5) / 2.5)) * Math.max(0, Math.min(1, (34 - Math.abs(zb)) / 3)) * (yb > 40 ? Math.max(0, Math.min(1, (15 - Math.abs(zb)) / 2.5)) : 1); if (m <= 0) return 0; return m * amp * 0.55 * scales(x, y, z); }; } // clean armor-scale engraving, body only
    case 'animal': return null; // kept smooth and clean (stripe fur read as layer lines and printed poorly)
    case 'robot': case 'rocket': case 'car': return (x, y, z) => amp * 3 * (groove(fr(x / (cell * 2.2))) + groove(fr(y / (cell * 2.2))) * 0.8);     // panel lines
    case 'vase': return (x, y, z) => amp * 2.2 * Math.sin(18 * Math.atan2(z, x));                                                                     // flutes
    case 'tower': return (x, y, z) => { const row = Math.floor(y / (cell * 0.9)); return amp * 3 * (groove(fr(y / (cell * 0.9))) + groove(fr((Math.atan2(z, x) * 20 + (row % 2) * 0.5) / 1.0 / 2.2))); }; // bricks
    default: return null;
  }
}

/* ---------- marching tetrahedra ---------- */
class Out { constructor() { this.a = new Float32Array(1 << 18); this.n = 0; } push(v) { if (this.n + 9 > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; } this.a.set(v, this.n); this.n += 9; } done() { return this.a.slice(0, this.n); } }
const TETS = [[0, 5, 1, 6], [0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6]];
const CORNER = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];

/** Marching tetrahedra over a regular grid. field(x,y,z) < 0 is inside. Returns Float32Array in STL space (Z up). */
function march({ o, h, nx, ny, nz, field, margin = 1e9 }) {
  const idx = (i, j, k) => (k * ny + j) * nx + i; const val = new Float32Array(nx * ny * nz).fill(NaN);
  const at = (i, j, k) => { const id = idx(i, j, k); let v = val[id]; if (v !== v) { v = field(o[0] + i * h, o[1] + j * h, o[2] + k * h); val[id] = v; v = val[id]; } return v; };
  const out = new Out(); const B = 4;
  const tri = (a, b, c, g) => { // orient so the normal points the way the field increases (= outward)
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nxn = uy * vz - uz * vy, nyn = uz * vx - ux * vz, nzn = ux * vy - uy * vx;
    const flip = nxn * g[0] + nyn * g[1] + nzn * g[2] < 0; const [p, q, r] = flip ? [a, c, b] : [a, b, c];
    // engine (x, y-up, z) -> STL space (x, -z, y): a proper rotation, faces stay outward
    out.push([p[0], -p[2], p[1], q[0], -q[2], q[1], r[0], -r[2], r[1]]);
  };
  const gradient = (tet, pos, cv) => { // gradient of the linear field inside one tetrahedron
    const p0 = pos(tet[0]), a = [1, 2, 3].map((n) => { const p = pos(tet[n]); return [p[0] - p0[0], p[1] - p0[1], p[2] - p0[2]]; }), b = [1, 2, 3].map((n) => cv[tet[n]] - cv[tet[0]]);
    const cr = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const c23 = cr(a[1], a[2]), c31 = cr(a[2], a[0]), c12 = cr(a[0], a[1]);
    const det = a[0][0] * c23[0] + a[0][1] * c23[1] + a[0][2] * c23[2] || 1e-12; return [0, 1, 2].map((k) => (b[0] * c23[k] + b[1] * c31[k] + b[2] * c12[k]) / det);
  };
  for (let bk = 0; bk < nz - 1; bk += B) for (let bj = 0; bj < ny - 1; bj += B) for (let bi = 0; bi < nx - 1; bi += B) {
    let near = false; for (const [dx, dy, dz] of CORNER) { const v = at(Math.min(bi + dx * B, nx - 1), Math.min(bj + dy * B, ny - 1), Math.min(bk + dz * B, nz - 1)); if (Math.abs(v) < margin) { near = true; break; } }
    if (!near) continue;
    for (let k = bk; k < Math.min(bk + B, nz - 1); k++) for (let j = bj; j < Math.min(bj + B, ny - 1); j++) for (let i = bi; i < Math.min(bi + B, nx - 1); i++) {
      const cv = new Array(8), cg = new Array(8); let neg = 0; for (let c = 0; c < 8; c++) { const [dx, dy, dz] = CORNER[c]; cv[c] = at(i + dx, j + dy, k + dz); cg[c] = idx(i + dx, j + dy, k + dz); if (cv[c] < 0) neg++; }
      if (neg === 0 || neg === 8) continue;
      const pos = (c) => [o[0] + (i + CORNER[c][0]) * h, o[1] + (j + CORNER[c][1]) * h, o[2] + (k + CORNER[c][2]) * h];
      const edge = (a, b) => { let A = a, Bv = b; if (cg[A] > cg[Bv]) { A = b; Bv = a; } const t = cv[A] / (cv[A] - cv[Bv]); const pa = pos(A), pb = pos(Bv); return [pa[0] + t * (pb[0] - pa[0]), pa[1] + t * (pb[1] - pa[1]), pa[2] + t * (pb[2] - pa[2])]; };
      for (const tet of TETS) {
        const ins = tet.filter((c) => cv[c] < 0), outs = tet.filter((c) => cv[c] >= 0); if (!ins.length || !outs.length) continue;
        const g = gradient(tet, pos, cv);
        if (ins.length === 1) tri(edge(ins[0], outs[0]), edge(ins[0], outs[1]), edge(ins[0], outs[2]), g);
        else if (outs.length === 1) tri(edge(outs[0], ins[0]), edge(outs[0], ins[1]), edge(outs[0], ins[2]), g);
        else { const e1 = edge(ins[0], outs[0]), e2 = edge(ins[0], outs[1]), e3 = edge(ins[1], outs[1]), e4 = edge(ins[1], outs[0]); tri(e1, e2, e3, g); tri(e1, e3, e4, g); }
      }
    }
  }
  return out.done();
}

/**
 * job: { parts (scaled, Y up), shape, s, off:[x,y,z], tier:'low'|'medium'|'high'|'ultra' }
 * returns Float32Array (9 numbers per triangle) in STL space (Z up), outward faces.
 */
function buildMesh({ parts, shape, s = 1, off = [0, 0, 0], tier = 'high', cuts = [], profile = null }) {
  const T = TIER[tier] ?? 1; const adds = parts.map((p) => p.slice()), subs = (cuts || []).map((p) => p.slice()); /* cuts: hollows, windows and holes of from-scratch models, already in model units */
  const place = (e) => {
    const [t, op, p] = e; if (t > T) return; let q;
    if (p[0] === 'k') q = ['k', p[1] * s + off[0], p[2] * s + off[1], p[3] * s + off[2], p[4] * s + off[0], p[5] * s + off[1], p[6] * s + off[2], p[7] * s, p[8] * s];
    else if (p[0] === 'w') q = ['w', p[1] * s + off[0], p[2] * s + off[1], p[3] * s + off[2], p[4] * s + off[0], p[5] * s + off[1], p[6] * s + off[2], p[7] * s + off[0], p[8] * s + off[1], p[9] * s + off[2], p[10] * s];
    else q = [p[0], p[1] * s + off[0], p[2] * s + off[1], p[3] * s + off[2], p[4] * s, p[5] * s, p[6] * s];
    (op === 'a' ? adds : subs).push(q);
  };
  for (const e of extras(shape)) place(e);
  // axis-aligned bounds of every primitive (used for the overall box and to skip far-away primitives while sampling)
  const boxOf = (p) => {
    const [t] = p;
    if (t === 'k') { const r = Math.max(p[7], p[8]); return { lo: [Math.min(p[1], p[4]) - r, Math.min(p[2], p[5]) - r, Math.min(p[3], p[6]) - r], hi: [Math.max(p[1], p[4]) + r, Math.max(p[2], p[5]) + r, Math.max(p[3], p[6]) + r] }; }
    if (t === 'w') { const r = p[10]; const xs = [p[1], p[4], p[7]], ys = [p[2], p[5], p[8]], zs = [p[3], p[6], p[9]]; return { lo: [Math.min(...xs) - r, Math.min(...ys) - r, Math.min(...zs) - r], hi: [Math.max(...xs) + r, Math.max(...ys) + r, Math.max(...zs) + r] }; }
    const [, x, y, z, a, b, c] = p; const ext = t === 's' ? [a, b, c] : t === 'b' ? [a / 2, b / 2, c / 2] : [a, b / 2, a];
    return { lo: [x - ext[0], y - ext[1], z - ext[2]], hi: [x + ext[0], y + ext[1], z + ext[2]] };
  };
  const bb = { mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9] }; const aBox = adds.map(boxOf);
  for (const b of aBox) for (let i = 0; i < 3; i++) { bb.mn[i] = Math.min(bb.mn[i], b.lo[i]); bb.mx[i] = Math.max(bb.mx[i], b.hi[i]); }
  const size = Math.max(bb.mx[0] - bb.mn[0], bb.mx[1] - bb.mn[1], bb.mx[2] - bb.mn[2]); const h = T >= 4 ? Math.max(MASTER_MIN_PITCH, size / MASTER_MAX_CELLS) : size / RES[T]; // master: as fine as 0.1 mm, limited by grid size so files stay printable/downloadable
  const pad = h * 3 + size * 0.02;
  const o = [bb.mn[0] - pad, bb.mn[1] - pad, bb.mn[2] - pad]; const dim = [0, 1, 2].map((i) => Math.ceil((bb.mx[i] + pad - o[i]) / h) + 1);
  const [nx, ny, nz] = dim;
  const iso = h * 0.0137; const blend = shape === 'dragon' || shape === 'boat' || shape === 'scratch' ? Math.max(size * 0.012, h * 1.5) : Math.max(size * 0.028, h * 2.2); const tex = textureFor(shape, size, T, bb, profile, h);
  const sBox = subs.map(boxOf);
  const lb = (b, x, y, z) => { const dx = Math.max(b.lo[0] - x, 0, x - b.hi[0]), dy = Math.max(b.lo[1] - y, 0, y - b.hi[1]), dz = Math.max(b.lo[2] - z, 0, z - b.hi[2]); return Math.sqrt(dx * dx + dy * dy + dz * dz); };
  const field = (x, y, z) => {
    let d = 1e9;
    for (let i = 0; i < adds.length; i++) { if (d < 1e8 && lb(aBox[i], x, y, z) * 0.85 >= d + blend) continue; d = smin(d, FN[adds[i][0]](x, y, z, adds[i]), blend); }
    for (let i = 0; i < subs.length; i++) { if (lb(sBox[i], x, y, z) * 0.85 >= h * 0.15 - d) continue; d = Math.max(d, -FN[subs[i][0]](x, y, z, subs[i]) + h * 0.15); }
    if (tex && Math.abs(d) < size * 0.05) d += tex(x, y, z); return d + iso; // iso nudges the surface off exact grid planes so flat faces never produce degenerate triangles
  };
  return dropSpecks(march({ o, h, nx, ny, nz, field, margin: process.env.NOSKIP ? 1e9 : 4 * h * 1.9 }));
}

/** Removes tiny floating specks (texture dust / stray fragments) that would print as loose blobs. Real parts are kept. */
function dropSpecks(F, minShare = 0.1) {
  if (process.env.KEEPALL) return F;
  const n = F.length / 9; if (n < 50) return F;
  const id = new Map(), P = []; const key = (i) => F[i].toFixed(4) + ',' + F[i + 1].toFixed(4) + ',' + F[i + 2].toFixed(4);
  const get = (k) => { let v = id.get(k); if (v === undefined) { v = id.size; id.set(k, v); P.push(v); } return v; };
  const find = (x) => { while (P[x] !== x) { P[x] = P[P[x]]; x = P[x]; } return x; };
  const tv = new Int32Array(n);
  for (let t = 0; t < n; t++) { const i = t * 9; const a = get(key(i)), b = get(key(i + 3)), c = get(key(i + 6)); tv[t] = a; const ra = find(a); P[find(b)] = ra; P[find(c)] = ra; }
  const cnt = new Map(); for (let t = 0; t < n; t++) { const r = find(tv[t]); cnt.set(r, (cnt.get(r) || 0) + 1); }
  let big = 0; for (const v of cnt.values()) big = Math.max(big, v);
  const keep = (r) => cnt.get(r) >= big * minShare;
  if ([...cnt.keys()].every(keep)) return F;
  const out = new Float32Array(F.length); let m = 0;
  for (let t = 0; t < n; t++) if (keep(find(tv[t]))) { out.set(F.subarray(t * 9, t * 9 + 9), m); m += 9; }
  return out.slice(0, m);
}

module.exports = { buildMesh, march, TIER, RES, MASTER_MIN_PITCH, MASTER_MAX_CELLS };
