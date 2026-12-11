'use strict';
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'isaiah3d-audit-'));
const port = 43000 + Math.floor(Math.random() * 15000);
const base = 'http://127.0.0.1:' + port;

// Exercise the actual fast date counter against its independent day-by-day
// reference implementation using a separate disposable SQLite database.
const oldDataDir = process.env.DATA_DIR;
process.env.DATA_DIR = path.join(temp, 'clock-reference');
const core = require('../lib/core');
if (oldDataDir === undefined) delete process.env.DATA_DIR; else process.env.DATA_DIR = oldDataDir;

const child = spawn(process.execPath, ['server.js'], {
  cwd: root,
  env: { ...process.env, DATA_DIR: temp, PORT: String(port), NODE_ENV: 'test' },
  stdio: ['ignore', 'pipe', 'pipe']
});
let output = '';
child.stdout.on('data', b => { output += b.toString(); });
child.stderr.on('data', b => { output += b.toString(); });

async function request(url, options = {}) {
  const method = options.method || (options.body !== undefined ? 'POST' : 'GET');
  const headers = { ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}), ...(options.token ? { Authorization: 'Bearer ' + options.token } : {}), ...(options.headers || {}) };
  const response = await fetch(base + url, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(options.timeout || 90000)
  });
  const type = response.headers.get('content-type') || '';
  const body = type.includes('json') ? await response.json() : await response.arrayBuffer();
  if (!response.ok && !options.allowError) {
    throw new Error(url + ' returned HTTP ' + response.status + ': ' + (typeof body === 'object' && body.error ? body.error : 'non-JSON response'));
  }
  return { response, body };
}

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) throw new Error('Server exited before startup.\n' + output);
    try { const r = await fetch(base + '/api/store', { signal: AbortSignal.timeout(1500) }); if (r.ok) return; }
    catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Server did not become ready.\n' + output);
}

(async () => {
  const passed = [];
  try {
    await waitForServer();

    assert.equal(core.activeDays('2026-12-10', '2026-12-16', []), 5, 'Thu-Wed should count Thu, Fri, Mon, Tue and Wed');
    assert.equal(core.activeDays('2026-12-12', '2026-12-14', []), 1, 'Saturday-to-Monday should count Monday only');
    assert.equal(core.activeDays('2026-12-13', '2026-12-13', []), 0, 'Sunday must not count');
    assert.equal(core.activeDays('2026-12-14', '2026-12-14', []), 1, 'Monday must count');
    assert.equal(core.activeDays('2026-12-10', '2026-12-16', [{ start_date: '2026-12-14', end_date: '2026-12-15' }]), 3, 'Paused Monday and Tuesday must be excluded');
    for (let i = 0; i < 40; i++) {
      const start = core.addDays('2026-01-01', i * 7);
      const end = core.addDays(start, 25 + (i % 11));
      const pauses = [{ start_date: core.addDays(start, 4), end_date: core.addDays(start, 8) }];
      assert.equal(core.activeDays(start, end, pauses), core.activeDaysSlow(start, end, pauses), 'Fast and reference counters differ for ' + start + ' through ' + end);
    }
    passed.push('Monday-Friday order timer, weekend pauses and 40 date-range parity checks');

    const page = await request('/');
    assert.match(page.response.headers.get('content-type') || '', /text\/html/);
    assert.match(await (await fetch(base + '/')).text(), /\/app\.js/);
    passed.push('homepage HTML');

    for (const file of ['/app.js', '/admin.js', '/modelcreator-ui.js', '/viewer.js', '/util.js', '/compute.js', '/gen-worker.js']) {
      const r = await fetch(base + file);
      assert.equal(r.status, 200, file + ' did not load');
      assert.ok(Number(r.headers.get('content-length') || 0) > 0 || (await r.arrayBuffer()).byteLength > 0, file + ' is empty');
    }
    passed.push('storefront and Model Creator browser assets');

    for (const route of ['/api/store', '/api/home', '/api/products', '/api/bundles', '/api/site-config']) {
      const r = await request(route);
      assert.ok(r.body && typeof r.body === 'object', route + ' returned invalid JSON');
    }
    passed.push('public store, home, catalog, bundles and configuration APIs');

    const unauth = await request('/api/admin/modelcreator', { allowError: true });
    assert.equal(unauth.response.status, 401, 'Model Creator admin API should reject anonymous visitors');
    passed.push('Model Creator admin route access control');

    await request('/api/admin/setup', { body: { name: 'Audit Test', email: 'audit@example.invalid', password: 'Temporary-Audit-Password-123!' } });
    const login = await request('/api/admin/login', { body: { email: 'audit@example.invalid', password: 'Temporary-Audit-Password-123!' } });
    const token = login.body.token;
    assert.match(token, /^[a-f0-9]{64}$/);
    const state = await request('/api/admin/modelcreator', { token });
    assert.ok(Array.isArray(state.body.lessons) && Array.isArray(state.body.reports));
    passed.push('temporary admin setup, login and Model Creator state');

    const created = await request('/api/admin/modelcreator/lessons', { token, body: {
      phrase: 'audit cupcake', fix_text: 'audit test lesson', arch: 'food', traits: {}, p: {}, image: '', notes: 'Temporary automated test'
    }});
    assert.ok(Array.isArray(created.body.lessons) && created.body.lessons.some(x => x.phrase === 'audit cupcake'));
    const lessonRow = created.body.lessons.find(x => x.phrase === 'audit cupcake');
    assert.ok(lessonRow && lessonRow.id, 'Saved lesson has no database ID');
    const test = await request('/api/admin/modelcreator/test', { token, body: { prompt: 'audit cupcake' } });
    assert.ok(Number(test.body.parts) > 0, 'Model Creator produced no parts');
    assert.ok(Array.isArray(test.body.how), 'Model Creator did not return build explanation');
    passed.push('Model Creator lesson create and model-generation test');

    const report = await request('/api/design/report', { body: { prompt: 'audit test model report', note: 'Automated smoke test' } });
    assert.equal(report.body.ok, true);
    const stateWithReport = await request('/api/admin/modelcreator', { token });
    const reportRow = stateWithReport.body.reports.find(x => x.prompt === 'audit test model report');
    assert.ok(reportRow, 'Visitor report was not visible to admin');
    await request('/api/admin/modelcreator/reports/' + reportRow.id, { token, method: 'DELETE' });
    passed.push('visitor model report submission and admin dismissal');

    const preview = await request('/api/admin/modelcreator/preview', {
      token, body: { prompt: 'cupcake', draft: { phrase: 'cupcake', arch: 'food', fix_text: '', traits: {}, p: {} } }
    });
    assert.ok(preview.body instanceof ArrayBuffer, 'Preview did not return binary mesh data');
    assert.ok(preview.body.byteLength > 32, 'Preview mesh is empty');
    const view = new DataView(preview.body);
    assert.ok(view.getUint32(0, true) > 0, 'Preview mesh has no vertices');
    assert.ok(view.getUint32(4, true) > 0, 'Preview mesh has no triangles');
    passed.push('Model Creator real 3D preview generation');

    const stl = await request('/api/design/stl', { body: { shape: 'scratch', prompt: 'cupcake', size_mm: 80 } });
    assert.ok(stl.body instanceof ArrayBuffer && stl.body.byteLength > 84, 'STL generation returned an empty file');
    passed.push('custom design STL generation');

    const after = await request('/api/admin/modelcreator/lessons/' + lessonRow.id, { token, method: 'DELETE' });
    assert.ok(Array.isArray(after.body.lessons) && !after.body.lessons.some(x => x.id === lessonRow.id), 'Model Creator lesson delete did not remove the lesson');
    passed.push('Model Creator lesson deletion');

    console.log('PASS: ' + passed.length + ' integration groups');
    for (const p of passed) console.log('  ✓ ' + p);
  } catch (error) {
    console.error('FAIL: ' + error.stack + '\n--- server output ---\n' + output);
    process.exitCode = 1;
  } finally {
    child.kill('SIGTERM');
    await new Promise(resolve => setTimeout(resolve, 400));
    fs.rmSync(temp, { recursive: true, force: true });
  }
})();