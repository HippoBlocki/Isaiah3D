'use strict';
// Compact welded mesh for the browser preview: quantised 16-bit positions + 32-bit indices.
// Layout: u32 nv, u32 nt, f32 min[3], f32 step[3], u16 pos[nv*3] (padded to 4), u32 idx[nt*3]
function fromFlat(F) {
  const n = F.length / 9; let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let i = 0; i < F.length; i += 3) for (let k = 0; k < 3; k++) { const v = F[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
  const step = [0, 1, 2].map((k) => Math.max((mx[k] - mn[k]) / 65535, 1e-9));
  const map = new Map(); const pos = []; const idx = new Uint32Array(n * 3);
  for (let i = 0; i < n * 3; i++) {
    const q = [0, 1, 2].map((k) => Math.round((F[i * 3 + k] - mn[k]) / step[k]));
    const key = q[0] * 4294967296 + q[1] * 65536 + q[2]; // q<=65535 so this is unique (q0*2^32 + q1*2^16 + q2)
    let id = map.get(key); if (id === undefined) { id = pos.length / 3; map.set(key, id); pos.push(q[0], q[1], q[2]); } idx[i] = id;
  }
  const nv = pos.length / 3; const pad = (nv * 6) % 4; const head = 32; const buf = Buffer.alloc(head + nv * 6 + pad + n * 12);
  buf.writeUInt32LE(nv, 0); buf.writeUInt32LE(n, 4); for (let k = 0; k < 3; k++) { buf.writeFloatLE(mn[k], 8 + k * 4); buf.writeFloatLE(step[k], 20 + k * 4); }
  let o = head; for (let i = 0; i < pos.length; i++) { buf.writeUInt16LE(pos[i], o); o += 2; } o += pad;
  for (let i = 0; i < idx.length; i++) { buf.writeUInt32LE(idx[i], o); o += 4; }
  return buf;
}
function stlToFlat(b) { const n = b.readUInt32LE(80); const F = new Float32Array(n * 9); for (let i = 0; i < n; i++) { const o = 84 + i * 50 + 12; for (let k = 0; k < 9; k++) F[i * 9 + k] = b.readFloatLE(o + k * 4); } return F; }
module.exports = { fromFlat, stlToFlat };
