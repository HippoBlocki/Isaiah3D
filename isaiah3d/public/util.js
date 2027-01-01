// Shared helpers for storefront and admin.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const money = (c) => '$' + ((Number(c) || 0) / 100).toFixed(2);
export const mins = (m) => { m = Math.round(m || 0); const h = Math.floor(m / 60), r = m % 60; return h ? `${h} h ${r} min` : `${r} min`; };
export const fmtDate = (d) => { if (!d) return '—'; const x = new Date(String(d).length === 10 ? d + 'T12:00:00' : d); return x.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }); };

export async function api(path, { method, body, signal, timeoutMs } = {}) {
  const m = method || (body !== undefined ? 'POST' : 'GET');
  // Read-only requests should never leave a route stuck on a skeleton forever.
  // Writes/model-generation keep their existing caller-controlled timeout behavior.
  const limit = timeoutMs ?? (m === 'GET' ? 20000 : 0);
  const controller = limit > 0 && typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), limit) : null;
  const requestSignal = signal || controller?.signal;
  try {
    const r = await fetch('/api' + path, { method: m, credentials: 'same-origin', headers: m === 'GET' ? {} : { 'Content-Type': 'application/json' }, body: body !== undefined ? JSON.stringify(body) : undefined, ...(requestSignal ? { signal: requestSignal } : {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error([j.error || 'Something went wrong. Please try again.', j.detail].filter(Boolean).join(' — ')), { status: r.status, detail: j.detail });
    return j;
  } catch (error) {
    if (controller?.signal.aborted && !signal) throw Object.assign(new Error('The server took too long to respond. Please try again.'), { code: 'API_TIMEOUT' });
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
export async function apiPage(path) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 20000) : null;
  try {
    const r = await fetch('/api' + path, { credentials: 'same-origin', ...(controller ? { signal: controller.signal } : {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong. Please try again.'), { status: r.status });
    return { items: j, total: +r.headers.get('X-Total-Count') || j.length };
  } catch (error) {
    if (controller?.signal.aborted) throw Object.assign(new Error('The server took too long to respond. Please try again.'), { code: 'API_TIMEOUT' });
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
export const store = {
  get(k, d) { try { const v = localStorage.getItem('i3d_' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('i3d_' + k, JSON.stringify(v)); } catch { /* storage blocked */ } },
};
export function toast(msg, kind = 'ok') {
  let box = $('#toasts'); if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.append(box); }
  const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg; box.append(t); setTimeout(() => t.remove(), 4200);
}
export const fileToB64 = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });

// Downscale big photos in the browser before upload (keeps pages fast and uploads small).
export async function shrinkImage(file, max = 1600, quality = 0.82) {
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) return fileToB64(file);
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const s = Math.min(1, max / Math.max(img.width, img.height)); if (s === 1 && file.size < 900000) return fileToB64(file);
    const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', quality);
  } finally { URL.revokeObjectURL(url); }
}

// Lightweight 2D silhouette of a model's parts (side view). Used on cards: no images or WebGL needed.
const lum = (h) => { const n = parseInt(String(h).slice(1), 16) || 0; return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
const lift = (h) => { if (lum(h) >= 0.3) return h; const n = parseInt(String(h).slice(1), 16) || 0, m = (v, t) => Math.round(v + (t - v) * 0.55); return '#' + [m(n >> 16, 120), m((n >> 8) & 255, 135), m(n & 255, 170)].map((v) => v.toString(16).padStart(2, '0')).join(''); };
export function silhouette(parts, hex = '#2f6bff', id = 's') {
  const dark = lum(hex) < 0.3; hex = lift(hex);
  if (!parts || !parts.length) return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect x="30" y="30" width="40" height="40" rx="6" fill="${hex}" opacity=".5"/></svg>`;
  let x0 = 1e9, x1 = -1e9, y1 = 0;
  for (const [t, x, y, , a, b] of parts) { const w = t === 'b' ? a / 2 : a; const h = t === 's' ? b : b / 2; x0 = Math.min(x0, x - w); x1 = Math.max(x1, x + w); y1 = Math.max(y1, y + h); }
  const W = x1 - x0, H = y1, pad = Math.max(W, H) * 0.12, vw = W + pad * 2, vh = H + pad * 2;
  const sh = parts.map(([t, x, y, , a, b]) => {
    const cx = x - x0 + pad, cy = vh - pad - y;
    if (t === 's') return `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${a}" ry="${b}"/>`;
    if (t === 'b') return `<rect x="${(cx - a / 2).toFixed(1)}" y="${(cy - b / 2).toFixed(1)}" width="${a}" height="${b}" rx="1.5"/>`;
    if (t === 'c') return `<rect x="${(cx - a).toFixed(1)}" y="${(cy - b / 2).toFixed(1)}" width="${a * 2}" height="${b}" rx="1.5"/>`;
    return `<polygon points="${(cx - a).toFixed(1)},${(cy + b / 2).toFixed(1)} ${(cx + a).toFixed(1)},${(cy + b / 2).toFixed(1)} ${cx.toFixed(1)},${(cy - b / 2).toFixed(1)}"/>`;
  }).join('');
  return `<svg viewBox="0 0 ${vw.toFixed(1)} ${vh.toFixed(1)}" role="img" aria-hidden="true"><defs><linearGradient id="g${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hex}"/><stop offset="1" stop-color="${hex}" stop-opacity=".55"/></linearGradient></defs><g fill="url(#g${id})" stroke="${dark ? 'rgba(140,190,255,.85)' : 'rgba(255,255,255,.3)'}" stroke-width="${(Math.max(W, H) / 150).toFixed(2)}">${sh}</g></svg>`;
}
