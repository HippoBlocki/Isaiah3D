'use strict';
// Turns the shape engine's parts into a real, printable binary STL (millimetres, Z up).
// part: [type, cx, cy, cz, a, b, c]  s=ellipsoid  b=box  c=cylinder  n=cone  (y is "up" in the engine)

const SEG = 28, RING = 14;

function pushTri(out, a, b, c) { out.push([a, b, c]); }

function ellipsoid(out, [cx, cy, cz], [rx, ry, rz]) {
  const P = (i, j) => { const th = (Math.PI * i) / RING, ph = (2 * Math.PI * j) / SEG; return [cx + rx * Math.sin(th) * Math.cos(ph), cy + ry * Math.cos(th), cz + rz * Math.sin(th) * Math.sin(ph)]; };
  for (let i = 0; i < RING; i++) for (let j = 0; j < SEG; j++) {
    const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
    if (i > 0) pushTri(out, a, b, d); if (i < RING - 1) pushTri(out, d, b, c);
  }
}
function box(out, [cx, cy, cz], [w, h, d]) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  for (const [a, b, c, d2] of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]]) { pushTri(out, v[a], v[c], v[b]); pushTri(out, v[a], v[d2], v[c]); }
}
function cylinder(out, [cx, cy, cz], r, h, cone = false) {
  const yb = cy - h / 2, yt = cy + h / 2, rt = cone ? 0 : r;
  const ring = (y, rad, j) => { const t = (2 * Math.PI * j) / SEG; return [cx + rad * Math.cos(t), y, cz + rad * Math.sin(t)]; };
  for (let j = 0; j < SEG; j++) {
    const b0 = ring(yb, r, j), b1 = ring(yb, r, j + 1), t0 = ring(yt, rt, j), t1 = ring(yt, rt, j + 1);
    pushTri(out, [cx, yb, cz], b1, b0);                // bottom cap
    pushTri(out, b0, b1, t1); if (!cone) pushTri(out, b0, t1, t0); // side
    if (!cone) pushTri(out, [cx, yt, cz], t0, t1);     // top cap
  }
}

function trianglesFor(parts) {
  const out = [];
  for (const [t, x, y, z, a, b, c] of parts) {
    if (t === 's') ellipsoid(out, [x, y, z], [a, b, c]);
    else if (t === 'b') box(out, [x, y, z], [a, b, c]);
    else if (t === 'c') cylinder(out, [x, y, z], a, b);
    else cylinder(out, [x, y, z], a, b, true);
  }
  return out;
}

// engine (x, y-up, z) -> STL (x, -z, y): keeps the model upright and right-handed
const toStlSpace = ([x, y, z]) => [x, -z, y];

// Outward-facing triangles in STL space (Z up), ready to write or render.
const solid = (parts) => trianglesFor(parts).map(([a, b, c]) => [toStlSpace(a), toStlSpace(c), toStlSpace(b)]);

function trisToStl(tris, name = 'isaiah3d') {
  const buf = Buffer.alloc(84 + tris.length * 50);
  buf.write(`Isaiah 3D ${name}`.slice(0, 79), 0, 'latin1'); buf.writeUInt32LE(tris.length, 80);
  let o = 84;
  for (const [a, b, c] of tris) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1; n = n.map((x) => x / l);
    for (const vec of [n, a, b, c]) for (const x of vec) { buf.writeFloatLE(x, o); o += 4; }
    buf.writeUInt16LE(0, o); o += 2;
  }
  return buf;
}
const toStl = (parts, name) => trisToStl(solid(parts), name);
// volume in mm^3 of a closed, outward-facing mesh
const volume = (tris) => tris.reduce((acc, [a, b, c]) => acc + (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6, 0);
// Flat (Float32Array, 9 numbers per triangle) versions for large detailed meshes.
function flatToStl(F, name = 'isaiah3d') {
  const n = F.length / 9; const buf = Buffer.alloc(84 + n * 50); buf.write(`Isaiah 3D ${name}`.slice(0, 79), 0, 'latin1'); buf.writeUInt32LE(n, 80); let o = 84;
  for (let t = 0; t < n; t++) {
    const b = t * 9; const ux = F[b + 3] - F[b], uy = F[b + 4] - F[b + 1], uz = F[b + 5] - F[b + 2], vx = F[b + 6] - F[b], vy = F[b + 7] - F[b + 1], vz = F[b + 8] - F[b + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; buf.writeFloatLE(x / l, o); buf.writeFloatLE(y / l, o + 4); buf.writeFloatLE(z / l, o + 8); o += 12;
    for (let k = 0; k < 9; k++) { buf.writeFloatLE(F[b + k], o); o += 4; } buf.writeUInt16LE(0, o); o += 2;
  }
  return buf;
}
const flatVolume = (F) => { let v = 0; for (let t = 0; t < F.length; t += 9) { const a = [F[t], F[t + 1], F[t + 2]], b = [F[t + 3], F[t + 4], F[t + 5]], c = [F[t + 6], F[t + 7], F[t + 8]]; v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return v; };
const flatBounds = (F) => { const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < F.length; i += 3) for (let k = 0; k < 3; k++) { if (F[i + k] < mn[k]) mn[k] = F[i + k]; if (F[i + k] > mx[k]) mx[k] = F[i + k]; } return { mn, mx }; };
module.exports = { toStl, solid, trisToStl, volume, flatToStl, flatVolume, flatBounds };
