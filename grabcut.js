'use strict';
// Subject cut-out for busy backgrounds (water, hills, sky, rooms): a compact GrabCut.
// Colors of "probably the item" (inside a box) and "definitely background" (outside it) are modeled with Gaussian
// mixtures, then a graph min-cut picks the cleanest outline, preferring cuts along strong color edges. Repeated a few times.
// Pure JS, no network, no model files.

const K = 5;

function kmeans(samples, k, iters = 8) { // samples: array of [r,g,b]; returns assignment array
  const n = samples.length; const assign = new Int32Array(n); if (!n) return assign;
  const cent = []; for (let i = 0; i < k; i++) cent.push(samples[Math.floor((i + 0.5) * n / k)].slice());
  for (let it = 0; it < iters; it++) {
    const sum = Array.from({ length: k }, () => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) { let b = 0, bd = 1e18; const s = samples[i]; for (let c = 0; c < k; c++) { const d = (s[0] - cent[c][0]) ** 2 + (s[1] - cent[c][1]) ** 2 + (s[2] - cent[c][2]) ** 2; if (d < bd) { bd = d; b = c; } } assign[i] = b; const a = sum[b]; a[0] += s[0]; a[1] += s[1]; a[2] += s[2]; a[3]++; }
    for (let c = 0; c < k; c++) if (sum[c][3]) cent[c] = [sum[c][0] / sum[c][3], sum[c][1] / sum[c][3], sum[c][2] / sum[c][3]];
  }
  return assign;
}
function fitGmm(samples, assign, k) {
  const comps = []; const n = samples.length;
  for (let c = 0; c < k; c++) {
    let cnt = 0, m = [0, 0, 0]; for (let i = 0; i < n; i++) if (assign[i] === c) { cnt++; m[0] += samples[i][0]; m[1] += samples[i][1]; m[2] += samples[i][2]; }
    if (cnt < 2) continue; m = m.map((v) => v / cnt); const cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let i = 0; i < n; i++) if (assign[i] === c) { const d = [samples[i][0] - m[0], samples[i][1] - m[1], samples[i][2] - m[2]]; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) cov[a][b] += d[a] * d[b]; }
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) cov[a][b] /= cnt; for (let a = 0; a < 3; a++) cov[a][a] += 6; // regularize
    const [[a, b, c2], [d, e, f], [g, h, i2]] = cov; const det = a * (e * i2 - f * h) - b * (d * i2 - f * g) + c2 * (d * h - e * g); if (!(det > 1e-6)) continue;
    const inv = [[(e * i2 - f * h) / det, (c2 * h - b * i2) / det, (b * f - c2 * e) / det], [(f * g - d * i2) / det, (a * i2 - c2 * g) / det, (c2 * d - a * f) / det], [(d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det]];
    comps.push({ w: cnt / n, m, inv, norm: Math.log(cnt / n) - 0.5 * Math.log(det) });
  }
  return comps;
}
// negative log-likelihood of a color under the mixture
function nll(g, r, gr, b) {
  let best = 1e18; for (const c of g) { const d0 = r - c.m[0], d1 = gr - c.m[1], d2 = b - c.m[2]; const q = d0 * (c.inv[0][0] * d0 + c.inv[0][1] * d1 + c.inv[0][2] * d2) + d1 * (c.inv[1][0] * d0 + c.inv[1][1] * d1 + c.inv[1][2] * d2) + d2 * (c.inv[2][0] * d0 + c.inv[2][1] * d1 + c.inv[2][2] * d2); const v = -c.norm + 0.5 * q; if (v < best) best = v; }
  return best;
}

/* Dinic max-flow on a pixel grid. Nodes 0..N-1 pixels, S=N, T=N+1. */
class Flow {
  constructor(n, maxEdges) { this.n = n; this.head = new Int32Array(n).fill(-1); this.to = new Int32Array(maxEdges * 2); this.next = new Int32Array(maxEdges * 2); this.cap = new Float32Array(maxEdges * 2); this.m = 0; }
  add(u, v, c, rc = 0) { this.to[this.m] = v; this.cap[this.m] = c; this.next[this.m] = this.head[u]; this.head[u] = this.m++; this.to[this.m] = u; this.cap[this.m] = rc; this.next[this.m] = this.head[v]; this.head[v] = this.m++; }
  run(s, t) {
    const n = this.n, level = new Int32Array(n), it = new Int32Array(n), q = new Int32Array(n); let flow = 0;
    const bfs = () => { level.fill(-1); level[s] = 0; let qh = 0, qt = 0; q[qt++] = s; while (qh < qt) { const u = q[qh++]; for (let e = this.head[u]; e !== -1; e = this.next[e]) if (this.cap[e] > 1e-6 && level[this.to[e]] < 0) { level[this.to[e]] = level[u] + 1; q[qt++] = this.to[e]; } } return level[t] >= 0; };
    const dfs = (u0, f0) => { // iterative DFS with path stack
      const stackU = [u0], stackE = []; 
      while (stackU.length) {
        const u = stackU[stackU.length - 1];
        if (u === t) { let f = f0; for (const e of stackE) f = Math.min(f, this.cap[e]); for (const e of stackE) { this.cap[e] -= f; this.cap[e ^ 1] += f; } return f; }
        let advanced = false;
        for (; it[u] !== -1; it[u] = this.next[it[u]]) { const e = it[u]; const v = this.to[e]; if (this.cap[e] > 1e-6 && level[v] === level[u] + 1) { stackE.push(e); stackU.push(v); advanced = true; break; } }
        if (!advanced) { level[u] = -1; stackU.pop(); stackE.pop(); }
      }
      return 0;
    };
    while (bfs()) { for (let i = 0; i < n; i++) it[i] = this.head[i]; let f; while ((f = dfs(s, 1e18)) > 1e-6) flow += f; }
    return flow;
  }
  sourceSide(s) { const seen = new Uint8Array(this.n); const st = [s]; seen[s] = 1; while (st.length) { const u = st.pop(); for (let e = this.head[u]; e !== -1; e = this.next[e]) if (this.cap[e] > 1e-6 && !seen[this.to[e]]) { seen[this.to[e]] = 1; st.push(this.to[e]); } } return seen; }
}

/**
 * px: Float32Array RGBA, gw x gh. rect: [x0,y0,x1,y1] in cells (item is probably inside). Returns Uint8Array mask (1 = item).
 * hints (optional): Uint8Array, 1 = sure item, 2 = sure background.
 */
function grabcut(px, gw, gh, rect, { iterations = 4, gamma = 40, hints = null } = {}) {
  const N = gw * gh; const [rx0, ry0, rx1, ry1] = rect;
  const inRect = (x, y) => x >= rx0 && x < rx1 && y >= ry0 && y < ry1;
  const state = new Uint8Array(N); // 0 sure BG, 1 sure FG, 2 unknown (inside the box)
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const i = y * gw + x; state[i] = inRect(x, y) ? 2 : 0; if (hints) { if (hints[i] === 1) state[i] = 1; else if (hints[i] === 2) state[i] = 0; } }
  const col = (i) => [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
  // edge weights (8-neighborhood)
  const nbr = [[1, 0], [0, 1], [1, 1], [-1, 1]]; let beta = 0, cnt = 0;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) for (const [dx, dy] of nbr) { const x2 = x + dx, y2 = y + dy; if (x2 < 0 || y2 < 0 || x2 >= gw || y2 >= gh) continue; const a = (y * gw + x) * 4, b = (y2 * gw + x2) * 4; beta += (px[a] - px[b]) ** 2 + (px[a + 1] - px[b + 1]) ** 2 + (px[a + 2] - px[b + 2]) ** 2; cnt++; }
  beta = 1 / (2 * (beta / cnt) + 1e-9);
  const label = new Uint8Array(N); for (let i = 0; i < N; i++) label[i] = state[i] === 0 ? 0 : 1; // start: everything in the box is item
  for (let iter = 0; iter < iterations; iter++) {
    const fgS = [], bgS = []; for (let i = 0; i < N; i++) (label[i] === 1 ? fgS : bgS).push(col(i));
    if (fgS.length < 30 || bgS.length < 30) break;
    const sub = (arr) => { if (arr.length <= 6000) return arr; const o = []; const st = arr.length / 6000; for (let i = 0; i < 6000; i++) o.push(arr[Math.floor(i * st)]); return o; };
    const fs = sub(fgS), bs = sub(bgS); const fg = fitGmm(fs, kmeans(fs, K), K), bg = fitGmm(bs, kmeans(bs, K), K); if (!fg.length || !bg.length) break;
    const fl = new Flow(N + 2, N * 5 + N * 2 + 10); const S = N, T = N + 1;
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const i = y * gw + x;
      if (state[i] === 0) fl.add(i, T, 1e9); else if (state[i] === 1) fl.add(S, i, 1e9);
      else { const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2]; const df = nll(fg, r, g, b), db = nll(bg, r, g, b); // cost of calling it BG = df ; of calling it FG = db
        fl.add(S, i, Math.max(0, db)); fl.add(i, T, Math.max(0, df)); }
      for (const [dx, dy] of nbr) { const x2 = x + dx, y2 = y + dy; if (x2 < 0 || y2 < 0 || x2 >= gw || y2 >= gh) continue; const j = y2 * gw + x2; const a = i * 4, b2 = j * 4; const d2 = (px[a] - px[b2]) ** 2 + (px[a + 1] - px[b2 + 1]) ** 2 + (px[a + 2] - px[b2 + 2]) ** 2; const w = (gamma / (dx && dy ? 1.414 : 1)) * Math.exp(-beta * d2); fl.add(i, j, w, w); }
    }
    fl.run(S, T); const side = fl.sourceSide(S); let changed = 0;
    for (let i = 0; i < N; i++) { const l = side[i] ? 1 : 0; if (l !== label[i]) changed++; label[i] = l; }
    if (changed < N * 0.001) break;
  }
  return label;
}
module.exports = { grabcut };
