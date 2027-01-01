/* Builds 3D models, pictures and downloads inside YOUR browser when the server asks it to (the free Cloudflare version).
   Normal pages keep calling the same /api addresses; when the server answers "501 computeJob" this script does the work,
   remembers the result on this device, and hands the page the finished file as if the server had made it. */
(() => {
  const realFetch = window.fetch.bind(window);
  const workers = []; const workerRestarts = [0, 0, 0]; const workerUnavailable = [false, false, false]; let rr = 0, ra = 0; const waiting = new Map(); let seq = 0;
  /* three helpers: two draw the little shop pictures, one is kept free so a 3D preview you open is never stuck behind them */
  const JOB_TIMEOUT_MS = 120000;
  const failWorkerJobs = (w, message) => {
    for (const [id, job] of waiting) {
      if (job.worker === w) {
        clearTimeout(job.timer);
        waiting.delete(id);
        job.rej(new Error(message));
      }
    }
  };
  const replaceWorker = (index, oldWorker) => {
    if (index < 0 || workers[index] !== oldWorker) return;
    if (workerRestarts[index] >= 1) {
      workers[index] = null;
      workerUnavailable[index] = true;
      return;
    }
    workerRestarts[index]++;
    try {
      workers[index] = makeWorker(index);
    } catch (error) {
      workers[index] = null;
      workerUnavailable[index] = true;
      console.error('Isaiah 3D could not restart its 3D worker:', error?.message || error);
    }
  };
  const makeWorker = (index) => {
    const w = new Worker('/gen-worker.js');
    w.onmessage = (e) => {
      const job = waiting.get(e.data.id);
      if (job) {
        clearTimeout(job.timer);
        waiting.delete(e.data.id);
        workerRestarts[index] = 0;
        workerUnavailable[index] = false;
        e.data.ok ? job.res(e.data) : job.rej(new Error(e.data.error || 'Could not build that.'));
      }
    };
    const crashed = (e) => {
      const message = e && e.message ? e.message : 'The 3D builder stopped unexpectedly. Please try again.';
      failWorkerJobs(w, message);
      w.terminate();
      replaceWorker(index, w);
      if (e && typeof e.preventDefault === 'function') e.preventDefault();
    };
    w.onerror = crashed;
    w.onmessageerror = () => crashed(null);
    return w;
  };
  const pool = (low) => {
    if (!workers.length) for (let i = 0; i < 3; i++) workers.push(null);
    const index = low ? ra++ % 2 : 2;
    if (workerUnavailable[index]) throw new Error('The 3D builder could not start. Please reload the page and try again.');
    if (!workers[index]) workers[index] = makeWorker(index);
    return workers[index];
  };
  const compute = (file, data) => new Promise((res, rej) => {
    const id = ++seq, worker = pool(file === 'artworker.js');
    const timer = setTimeout(() => {
      if (!waiting.has(id)) return;
      const message = 'The 3D builder took too long. Please try the preview again.';
      const index = workers.indexOf(worker);
      failWorkerJobs(worker, message);
      worker.terminate();
      replaceWorker(index, worker);
    }, JOB_TIMEOUT_MS);
    waiting.set(id, { res, rej, worker, timer });
    try { worker.postMessage({ id, file, data }); }
    catch (e) { clearTimeout(timer); waiting.delete(id); rej(e); }
  });
  const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const CACHE_VERSION = 'i3d-gen-v4';
  let cache = null; const getCache = async () => { try { return cache ||= await caches.open(CACHE_VERSION); } catch { return null; } };
  const inflight = new Map();

  async function runJob(job, init) {
    const key = job.finish ? '' : await hash(JSON.stringify([CACHE_VERSION, job.file, job.data]));
    const c = key && await getCache(); const ck = '/__gen/' + key;
    if (c) { const hit = await c.match(ck); if (hit) return hit; }
    const r = await compute(job.file, job.data);
    if (job.finish) {
      if (!r.json || !r.json.ok) return new Response(JSON.stringify({ error: (r.json && r.json.reason) || 'Could not build the model.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      return realFetch(job.finish.url, { ...init, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...job.finish.body, result: r.json }), credentials: 'same-origin' });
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
