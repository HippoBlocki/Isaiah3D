/* Builds 3D models, pictures and downloads inside YOUR browser when the server asks it to (the free Cloudflare version).
   Normal pages keep calling the same /api addresses; when the server answers "501 computeJob" this script does the work,
   remembers the result on this device, and hands the page the finished file as if the server had made it. */
(() => {
  const API = (window.API_BASE || '').replace(/\/+$/, '');
  const SITE = document.baseURI.split('#')[0].split('?')[0];
  const tok = () => { try { return localStorage.getItem('i3d_token') || ''; } catch { return ''; } };
  const setTok = (t) => { try { t ? localStorage.setItem('i3d_token', t) : localStorage.removeItem('i3d_token'); } catch { /* blocked storage: sign-in lasts until reload only */ } };
  const mine = (u) => typeof u === 'string' && /^\/(api|uploads)\//.test(u);
  /* every call to /api or /uploads goes to the server (API_BASE) and carries the sign-in token, if any */
  const nativeFetch = window.fetch.bind(window);
  const realFetch = async (input, init) => {
    let url = typeof input === 'string' ? input : input.url;
    if (!mine(url) && !(API && url.startsWith(API + '/'))) return nativeFetch(input, init);
    if (mine(url)) url = API + url; const h = new Headers((init && init.headers) || (typeof input !== 'string' ? input.headers : undefined) || {}); const t = tok(); if (t && !h.has('Authorization')) h.set('Authorization', 'Bearer ' + t);
    const res = await nativeFetch(url, { ...(init || {}), headers: h, credentials: 'omit' });
    if (/\/api\/admin\/(login|setup)$|\/api\/worker\/join$/.test(url) && res.ok) { try { const j = await res.clone().json(); if (j.token) setTok(j.token); } catch { /* ignore */ } }
    if (/\/api\/admin\/logout$/.test(url)) setTok('');
    return res;
  };
  const workers = []; let rr = 0, ra = 0; const waiting = new Map(); let seq = 0;
  /* three helpers: two draw the little shop pictures, one is kept free so a 3D preview you open is never stuck behind them */
  const pool = (low) => { if (!workers.length) for (let i = 0; i < 3; i++) { const w = new Worker(new URL('gen-worker.js', SITE)); w.onmessage = (e) => { const p = waiting.get(e.data.id); if (p) { waiting.delete(e.data.id); e.data.ok ? p.res(e.data) : p.rej(new Error(e.data.error || 'Could not build that.')); } }; workers.push(w); } return low ? workers[ra++ % 2] : workers[2]; };
  const compute = (file, data) => new Promise((res, rej) => { const id = ++seq; waiting.set(id, { res, rej }); pool(file === 'artworker.js').postMessage({ id, file, data }); });
  const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  let cache = null; const getCache = async () => { try { return cache ||= await caches.open('i3d-gen-v1'); } catch { return null; } };
  const inflight = new Map();

  async function runJob(job, init) {
    const key = job.finish ? '' : await hash(JSON.stringify([job.file, job.data]));
    const c = key && await getCache(); const ck = '/__gen/' + key;
    if (c) { const hit = await c.match(ck); if (hit) return hit; }
    const r = await compute(job.file, job.data);
    if (job.finish) {
      if (!r.json || !r.json.ok) return new Response(JSON.stringify({ error: (r.json && r.json.reason) || 'Could not build the model.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      return realFetch(job.finish.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...job.finish.body, result: r.json }) });
    }
    const out = new Response(r.bytes, { status: 200, headers: { 'Content-Type': r.type, 'Cache-Control': 'public, max-age=300' } });
    if (c) { try { await c.put(ck, out.clone()); } catch { /* storage full or blocked: fine */ } }
    return out;
  }
  window.fetch = async function (input, init) {
    const res = await realFetch(input, init);
    if (res.status !== 501) return res;
    let j = null; try { j = await res.clone().json(); } catch { return res; }
    if (!j || !j.computeJob) return res;
    const url = typeof input === 'string' ? input : input.url; const k = url + '|' + (init && init.body || '');
    if (!j.computeJob.finish && inflight.has(k)) return (await inflight.get(k)).clone();
    const p = runJob(j.computeJob, init); if (!j.computeJob.finish) { inflight.set(k, p); p.finally(() => inflight.delete(k)).catch(() => {}); }
    return (await p);
  };
  /* Pictures and links written into the page as /uploads/... or /api/... are pointed at the server; signed-in-only ones (order QR codes,
     exports) are fetched with the token and handed to the page as a file. */
  const fixEl = (el) => {
    if (!(el instanceof Element)) return;
    for (const a of [el, ...el.querySelectorAll('[src^="/"],[href^="/"]')]) {
      for (const n of ['src', 'href']) {
        const v = a.getAttribute && a.getAttribute(n); if (!v || !v.startsWith('/') || v.startsWith('//')) continue;
        if (/^\/api\/admin\//.test(v) && n === 'src' && a.tagName === 'IMG') { a.removeAttribute('src'); realFetch(v).then((r) => r.blob()).then((b) => { a.src = URL.createObjectURL(b); }).catch(() => {}); }
        else if (/^\/api\/admin\//.test(v)) { a.dataset.authHref = v; a.setAttribute('href', '#'); }
        else if (/^\/(api|uploads)\//.test(v)) a.setAttribute(n, API + v);
        else if (/^\/p\//.test(v) && n === 'href') a.setAttribute('href', SITE + v.slice(1));
      }
    }
  };
  if (API || location.pathname !== '/') new MutationObserver((ms) => ms.forEach((m) => { m.addedNodes.forEach(fixEl); if (m.type === 'attributes') fixEl(m.target); })).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'href'] });
  document.addEventListener('DOMContentLoaded', () => fixEl(document.documentElement));
  document.addEventListener('click', async (e) => {
    const a = e.target.closest && e.target.closest('a[data-auth-href]'); if (!a) return; e.preventDefault();
    try { const r = await realFetch(a.dataset.authHref); if (!r.ok) throw new Error('Download failed'); const u = document.createElement('a'); u.href = URL.createObjectURL(await r.blob()); const cd = r.headers.get('Content-Disposition') || ''; u.download = (/filename="?([^";]+)/.exec(cd) || [])[1] || a.dataset.authHref.split('/').pop().split('?')[0]; document.body.append(u); u.click(); u.remove(); setTimeout(() => URL.revokeObjectURL(u.href), 4000); } catch (x) { alert(x.message); }
  }, true);
  /* product pictures drawn on demand */
  const artTried = new Set();
  document.addEventListener('error', async (e) => {
    const im = e.target; if (!(im instanceof HTMLImageElement) || !/\/api\/art\//.test(im.src) || artTried.has(im)) return; artTried.add(im);
    try { const r = await window.fetch(im.src); if (r.ok) im.src = URL.createObjectURL(await r.blob()); } catch { /* leave the placeholder */ }
  }, true);
  /* "Free STL" links */
  document.addEventListener('click', async (e) => {
    const a = e.target.closest && e.target.closest('a[href*="/model.stl"]'); if (!a) return; e.preventDefault();
    const old = a.textContent; a.textContent = 'Building…';
    try { const r = await window.fetch(a.href); if (!r.ok) throw new Error('Download failed'); const u = document.createElement('a'); u.href = URL.createObjectURL(await r.blob()); u.download = (a.href.split('/').slice(-2)[0] || 'model') + '.stl'; document.body.append(u); u.click(); u.remove(); setTimeout(() => URL.revokeObjectURL(u.href), 4000); } catch (x) { alert(x.message); }
    a.textContent = old;
  }, true);
})();
