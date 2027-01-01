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
    assert.match(await (await fetch(base + '/')).text(), /app-feedback\.js/);
    passed.push('homepage HTML');

    for (const file of ['/app.js', '/admin.js', '/modelcreator-ui.js', '/app-feedback.js', '/admin-feedback.js', '/modelcreator-ui-feedback.js', '/viewer.js', '/util.js', '/compute.js', '/gen-worker.js']) {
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
    const homeData = await request('/api/home');
    assert.ok(Array.isArray(homeData.body.recommended) && homeData.body.recommended.length <= 4,
      'Homepage recommendations must be an array of at most four products');
    const recommendationPlans = [
      core.q.all("EXPLAIN QUERY PLAN SELECT id FROM products WHERE status=? ORDER BY id LIMIT 1", 'published'),
      core.q.all("EXPLAIN QUERY PLAN SELECT id FROM products WHERE status=? ORDER BY id DESC LIMIT 1", 'published'),
      core.q.all("EXPLAIN QUERY PLAN SELECT * FROM products WHERE status=? AND id>=? ORDER BY id LIMIT 12", 'published', 1)
    ];
    for (const plan of recommendationPlans) {
      assert.ok(!plan.some(row => /USE TEMP B-TREE FOR ORDER BY/i.test(String(row.detail || ''))),
        'Homepage recommendation sampling must not require a temporary sort');
    }
    assert.ok(recommendationPlans.every(plan => plan.some(row => /idx_products_status/i.test(String(row.detail || '')))),
      'Homepage recommendation bounds and sample must use the published-status index');

    const unauth = await request('/api/admin/modelcreator', { allowError: true });
    assert.equal(unauth.response.status, 401, 'Model Creator admin API should reject anonymous visitors');
    passed.push('Model Creator admin route access control');

    await request('/api/admin/setup', { body: { name: 'Audit Test', email: 'audit@example.invalid', password: 'Temporary-Audit-Password-123!' } });
    const login = await request('/api/admin/login', { body: { email: 'audit@example.invalid', password: 'Temporary-Audit-Password-123!' } });
    const token = login.body.token;
    assert.match(token, /^[a-f0-9]{64}$/);
    assert.match(login.response.headers.get('set-cookie') || '', /Max-Age=31536000(?:;|$)/, 'Normal admin session cookie should match the one-year server session');
    const sharedLogin = await request('/api/admin/login', { body: { email: 'audit@example.invalid', password: 'Temporary-Audit-Password-123!', shared: true } });
    assert.match(sharedLogin.response.headers.get('set-cookie') || '', /Max-Age=43200(?:;|$)/, 'Shared-computer cookie should expire after 12 hours');
    const state = await request('/api/admin/modelcreator', { token });
    assert.ok(!output.includes('Model creator tables:'), 'Model Creator startup hit a circular-import initialization warning: ' + output.slice(-1000));
    assert.ok(Array.isArray(state.body.lessons) && Array.isArray(state.body.reports));
    passed.push('temporary admin setup, login and Model Creator state');
    for (const route of ['/api/admin/dashboard', '/api/admin/health', '/api/admin/ai', '/api/admin/products', '/api/admin/orders', '/api/admin/queue', '/api/admin/settings', '/api/admin/designs', '/api/admin/reviews', '/api/admin/requests']) {
      const checked = await request(route, { token });
      assert.ok(checked.body !== undefined, 'Admin route returned no data: ' + route);
    }
    passed.push('admin dashboard, health, catalog, orders and operations APIs');

    // Verify the admin health and dashboard endpoints stay bounded on a larger
    // disposable spool catalog. Spools are created and removed only in this CI DB.
    const serverAuditSource = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
    assert.ok(serverAuditSource.includes("SELECT placed_date,completed_date,status FROM orders WHERE status IN ('received','approved','printing','ready')"),
      'Admin health overdue scan should select only the fields used by orderTimer');
    assert.ok(serverAuditSource.includes('SELECT id,material,color,grams FROM spools WHERE grams<? ORDER BY grams ASC, id ASC LIMIT 50'),
      'Dashboard low-filament scan must project only displayed fields and cap results in SQL');
    const spoolPrefix = 'CI' + Date.now().toString(36).toUpperCase();
    try {
      const spoolFixtures = Array.from({ length: 55 }, (_, i) => ({
        material: 'PLA', color: spoolPrefix + '-' + i, grams: 55 - i
      }));
      await request('/api/admin/spools-bulk', { token, body: { items: spoolFixtures.slice(0, 40) } });
      await request('/api/admin/spools-bulk', { token, body: { items: spoolFixtures.slice(40) } });
      const dashboard = await request('/api/admin/dashboard', { token });
      const low = dashboard.body.low_filament;
      assert.ok(Array.isArray(low), 'Admin dashboard must return a low-filament array');
      assert.equal(low.length, 50, 'Low-filament dashboard results should be capped at 50 despite 55 eligible test spools');
      assert.ok(low.every(row => Object.keys(row).sort().join(',') === 'color,grams,id,material'),
        'Dashboard should return only the four fields needed to display a low-filament spool');
      const grams = low.map(row => Number(row.grams));
      assert.ok(grams.every((value, i) => i === 0 || value >= grams[i - 1]),
        'Lowest-filament spools should appear first in the dashboard');
      const health = await request('/api/admin/health', { token });
      assert.ok(health.body.checks.some(check => check.name === 'Orders'),
        'Health check must still calculate and return order status after narrowing its query');
      passed.push('admin health narrow-column overdue scan and bounded, sorted low-filament dashboard results');
    } finally {
      const remaining = await request('/api/admin/spools', { token });
      for (const spool of remaining.body.filter(row => String(row.color).startsWith(spoolPrefix))) {
        await request('/api/admin/spools/' + spool.id, { token, method: 'DELETE' });
      }
    }

    // Exercise the vacation and printer-outage controls only in this disposable CI database.
    const adminUiSource = fs.readFileSync(path.join(root, 'public', 'admin.js'), 'utf8');
    assert.ok(adminUiSource.includes('id="pz"'), 'Vacation/pause control is missing from the admin panel');
    assert.ok(adminUiSource.includes('id="printer-broken"'), 'Printer-broken control is missing from the admin panel');
    assert.ok(adminUiSource.includes("api('/admin/pause'"), 'Pause buttons are not wired to the pause API');
    assert.ok(adminUiSource.includes('allow_orders: false'), 'Printer-broken mode must explicitly disable new orders');
    const printerPause = await request('/api/admin/pause', { token, body: {
      active: true, message: 'CI-only temporary printer pause', allow_orders: false
    }});
    assert.equal(printerPause.body.state.paused, true, 'Pause API did not enable pause mode');
    assert.equal(printerPause.body.state.canOrder, false, 'Printer-broken mode must stop new orders');
    const publicStorePaused = await request('/api/store');
    assert.equal(publicStorePaused.body.state.paused, true, 'Public store state did not reflect pause mode');
    const settingsPaused = await request('/api/admin/settings', { token });
    assert.equal(settingsPaused.body.pause_active, '1', 'Pause state was not saved to settings');
    assert.equal(settingsPaused.body.allow_orders_when_paused, '0', 'Printer-broken mode should not allow ordering');
    const deniedOrder = await request('/api/orders', { method: 'POST', body: {}, allowError: true });
    assert.equal(deniedOrder.response.status, 403, 'Orders API should reject new orders while the printer is paused');
    const browsePaused = await request('/api/home');
    assert.ok(browsePaused.body && typeof browsePaused.body === 'object', 'Store browsing should stay available during a pause');
    const resume = await request('/api/admin/pause', { token, body: {
      active: false, message: 'CI-only temporary printer pause', allow_orders: false
    }});
    assert.equal(resume.body.state.paused, false, 'Resume action did not clear pause mode');
    const settingsResumed = await request('/api/admin/settings', { token });
    assert.equal(settingsResumed.body.pause_active, '0', 'Pause state remained active after resume');
    passed.push('vacation and printer-broken pause controls, blocked orders, browsing and resume');

    const product = await request('/api/admin/products', { token, body: {
      name: 'Automated Audit Product', description: 'Disposable test product',
      status: 'published', material: 'PLA', shape: 'figurine', size_mm: 40, detail: 'low',
      colors: ['Blue'], qualities: ['standard'], stock: 1
    }});
    assert.ok(product.body.id > 0, 'Admin product create failed');
    const products = await request('/api/admin/products', { token });
    assert.ok(products.body.some(p => p.id === product.body.id), 'New product missing from admin list');
    const publicBeforeDelete = await request('/api/products?q=Automated%20Audit%20Product');
    assert.ok(publicBeforeDelete.body.items.some(p => p.id === product.body.id), 'Published test product did not appear in the public catalog');
    await request('/api/admin/recent-prints', { token, body: { product_id: product.body.id, image: '/audit-placeholder.jpg', caption: 'Audit print' }});
    const homeBeforeDelete = await request('/api/home');
    assert.ok(homeBeforeDelete.body.prints.some(p => p.name === 'Automated Audit Product'), 'Recent-print entry was not visible before deletion');
    await request('/api/admin/products/' + product.body.id, { token, method: 'DELETE' });
    const publicAfterDelete = await request('/api/products?q=Automated%20Audit%20Product');
    assert.ok(!publicAfterDelete.body.items.some(p => p.id === product.body.id), 'Deleted product is still present in the public catalog');
    const homeAfterDelete = await request('/api/home');
    assert.ok(!homeAfterDelete.body.prints.some(p => p.name === 'Automated Audit Product'), 'Deleted product still appears in the public recent-prints section');
    passed.push('admin product create, public catalog, recent-print cleanup and permanent deletion');


    // A query substring that is not a token prefix triggers the LIKE fallback when FTS5 is enabled.
    // The same assertions continue to cover search filters on SQLite builds without FTS5.
    const ftsAvailable = core.FTS_ON();
    const catA = await request('/api/admin/categories', { token, body: { name: 'CI Fallback A' }});
    const catB = await request('/api/admin/categories', { token, body: { name: 'CI Fallback B' }});
    const catC = await request('/api/admin/categories', { token, body: { name: 'CI Fallback C' }});
    const cats = await request('/api/admin/categories', { token });
    const slugA = cats.body.find(c => c.id === catA.body.id)?.slug;
    const slugC = cats.body.find(c => c.id === catC.body.id)?.slug;
    assert.ok(slugA && slugC, 'Could not create catalog fallback categories');
    const fallbackIds = [];
    async function createFallback(label, opts = {}) {
      const made = await request('/api/admin/products', { token, body: {
        name: 'xxfallbackneedlexx ' + label, description: 'CI fallback fixture',
        status: 'published', material: 'PLA', shape: 'figurine', size_mm: 40, detail: 'low',
        colors: [opts.color || 'Blue'], qualities: ['standard'],
        stock: opts.stock ?? 2, limited: opts.limited ?? true, made_to_order: false,
        category_id: opts.categoryId, price: opts.price ?? 12, price_override: true
      }});
      assert.ok(made.body.id > 0, 'Could not create fallback fixture ' + label);
      fallbackIds.push(made.body.id);
      return made.body.id;
    }
    const targetId = await createFallback('Target', { categoryId: catA.body.id });
    assert.ok((await request('/api/products?q=fallbackneedle')).body.items.some(p => p.id === targetId),
      'Substring search should find the fallback fixture');
    await createFallback('Wrong category', { categoryId: catB.body.id });
    await createFallback('Not limited', { categoryId: catA.body.id, limited: false });
    await createFallback('Too expensive', { categoryId: catA.body.id, price: 30 });
    await createFallback('Wrong color', { categoryId: catA.body.id, color: 'Red' });
    const filtered = await request('/api/products?q=fallbackneedle&category=' + encodeURIComponent(slugA) + '&status=limited&min=10&max=15&color=Blue');
    assert.deepEqual(filtered.body.items.map(p => p.id), [targetId],
      'Search fallback must keep category, limited status, price and color filters');
    const stockId = await createFallback('Available stock', { categoryId: catC.body.id, limited: false, stock: 2 });
    await createFallback('No stock', { categoryId: catC.body.id, limited: false, stock: 0 });
    const inStock = await request('/api/products?q=fallbackneedle&category=' + encodeURIComponent(slugC) + '&min=10&max=15&color=Blue&availability=in_stock');
    assert.deepEqual(inStock.body.items.map(p => p.id), [stockId], 'Search fallback must keep the in-stock filter');
    for (const id of fallbackIds) await request('/api/admin/products/' + id, { token, method: 'DELETE' });
    for (const id of [catA.body.id, catB.body.id, catC.body.id]) await request('/api/admin/categories/' + id, { token, method: 'DELETE' });
    passed.push(ftsAvailable
      ? 'FTS fallback preserves category, status, price, color and stock filters'
      : 'LIKE search preserves category, status, price, color and stock filters (FTS5 unavailable)');

    // A cart must be validated as a whole: two separate lines for the same
    // one-unit product cannot each pass the stock check independently.
    const stockGuard = await request('/api/admin/products', { token, body: {
      name: 'Audit Combined Stock Guard', description: 'Disposable combined-stock test',
      status: 'published', material: 'PLA', shape: 'figurine', size_mm: 40, detail: 'low',
      colors: ['Blue'], qualities: ['standard'], stock: 1
    }});
    const duplicateCart = await request('/api/cart/price', { body: { items: [
      { product_id: stockGuard.body.id, qty: 1, color: 'Blue', quality: 'standard' },
      { product_id: stockGuard.body.id, qty: 1, color: 'Blue', quality: 'standard' }
    ]}, allowError: true });
    assert.equal(duplicateCart.response.ok, false, 'Combined duplicate cart lines must not exceed product stock');
    assert.match(String(duplicateCart.body.error || ''), /entire cart|left/i, 'Combined stock rejection should explain the stock limit');
    await request('/api/admin/products/' + stockGuard.body.id, { token, method: 'DELETE' });
    passed.push('combined-cart stock validation across duplicate product lines');

    // Exercise a complete disposable order lifecycle in the isolated test DB.
    const orderProduct = await request('/api/admin/products', { token, body: {
      name: 'Audit Order Lifecycle Product', description: 'Disposable order lifecycle test',
      status: 'published', material: 'PLA', shape: 'figurine', size_mm: 40, detail: 'low',
      colors: ['Blue'], qualities: ['standard'], stock: 2
    }});
    const placed = await request('/api/orders', { body: {
      name: 'Audit Customer', email: 'audit-customer@example.invalid', relation: 'Family member',
      items: [{ product_id: orderProduct.body.id, qty: 1, color: 'Blue', quality: 'standard' }]
    }});
    assert.match(placed.body.number || '', /^ISA-\d{4}-\d{5}$/);
    assert.equal(placed.body.status, 'received');
    const orderRows = await request('/api/admin/orders', { token });
    const orderRow = orderRows.body.find(x => x.number === placed.body.number);
    assert.ok(orderRow && orderRow.id, 'Placed order was not visible in admin order queue');
    for (const status of ['approved', 'printing', 'ready', 'completed']) {
      const changed = await request('/api/admin/orders/' + orderRow.id, { token, method: 'PATCH', body: { status, send_email: false }});
      assert.equal(changed.body.status, status, 'Order did not transition to ' + status);
    }
    const finished = await request('/api/admin/orders/' + orderRow.id, { token });
    assert.equal(finished.body.status, 'completed');
    assert.ok(finished.body.completed_date, 'Completed order should record its completion date');
    passed.push('disposable checkout, admin queue visibility and received-to-completed order lifecycle');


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

    const report = await request('/api/design/report', { body: { prompt: 'Create a dragon', note: 'The dragon is missing its wings and the tail is too short' } });
    assert.equal(report.body.ok, true);
    assert.ok(report.body.attempt?.prompt, 'A customer flag must immediately create an attempted revised prompt');
    assert.ok(report.body.attempt.directives.includes('two wings'), 'The attempt must use the reported missing wings');
    assert.ok(report.body.attempt.directives.includes('long curved tail'), 'The attempt must use the reported short tail');
    const stateWithReport = await request('/api/admin/modelcreator', { token });
    const reportRow = stateWithReport.body.reports.find(x => x.prompt === 'Create a dragon');
    assert.ok(reportRow, 'Visitor report was not visible to admin');
    assert.equal(reportRow.note, 'The dragon is missing its wings and the tail is too short', 'Visitor correction text was not stored with the report');
    assert.equal(report.body.attempts.length, 3, 'A customer flag must create three improvement candidates');
    assert.equal(new Set(report.body.attempts.map(x => x.prompt)).size, 3, 'The three candidates must use different prompts');
    assert.equal(reportRow.attempt_count, 3, 'All three improvement attempts were not recorded');
    assert.equal(reportRow.attempt_history.length, 3, 'All three attempts were not retained in attempt history');
    assert.ok(reportRow.attempt_history.every(x => x.attempt_prompt), 'An attempted prompt was not visible to the owner');
    assert.deepEqual(new Set(reportRow.attempt_history.map(x => x.attempt_strategy)), new Set(['Direct correction', 'Feature emphasis', 'Silhouette balance']), 'Each improvement strategy must be saved');
    const attemptPreview = await request('/api/admin/modelcreator/reports/' + reportRow.id + '/preview', { token, body: { lod: 'low' } });
    assert.ok(attemptPreview.body instanceof ArrayBuffer && attemptPreview.body.byteLength > 32, 'Owner could not preview the attempted 3D model');

    const secondReport = await request('/api/design/report', { body: { prompt: 'Create a dragon', note: 'The wings are still too small' } });
    assert.equal(secondReport.body.ok, true);
    assert.ok(secondReport.body.attempt.prompt.includes('oversized wings'), 'A repeat flag should try a stronger, different model');
    const stateAfterSecond = await request('/api/admin/modelcreator', { token });
    const updatedReport = stateAfterSecond.body.reports.find(x => x.id === reportRow.id);
    assert.equal(updatedReport.attempt_count, 6, 'Repeated flags must record three more improvement attempts');
    assert.equal(updatedReport.attempt_history.length, 6, 'Earlier attempts were overwritten instead of retained');
    assert.ok(updatedReport.attempt_history.some(x => x.customer_note === 'The dragon is missing its wings and the tail is too short'));

    const revisedChat = await request('/api/assistant', { body: { message: secondReport.body.attempt.prompt } });
    assert.equal(revisedChat.body.scratch, true, 'The customer chatbot did not turn the automatic revision prompt into a new scratch model');
    assert.ok(revisedChat.body.design?.spec, 'The customer chatbot did not return the revised model');

    const selectedAttempt = updatedReport.attempt_history.find(x => x.attempt_strategy === 'Feature emphasis');
    assert.ok(selectedAttempt?.id, 'The owner could not select a specific saved improvement attempt');
    const selectedAttemptPreview = await request('/api/admin/modelcreator/reports/' + reportRow.id + '/attempts/' + selectedAttempt.id + '/preview', { token, body: { lod: 'low' } });
    assert.ok(selectedAttemptPreview.body instanceof ArrayBuffer && selectedAttemptPreview.body.byteLength > 32, 'Owner could not preview the selected improvement attempt');
    const taughtFeedback = await request('/api/admin/modelcreator/lessons', { token, body: {
      phrase: 'audit dragon feedback', fix_text: selectedAttempt.attempt_directives.join(' '),
      arch: selectedAttempt.attempt_arch || 'quad', traits: selectedAttempt.attempt_blueprint?.traits || {},
      p: selectedAttempt.attempt_blueprint?.p || {}, image: '', notes: 'Owner-approved feedback test',
      report_id: reportRow.id, report_attempt_id: selectedAttempt.id
    }});
    const taughtLesson = taughtFeedback.body.lessons.find(x => x.phrase === 'audit dragon feedback');
    assert.ok(taughtLesson, 'The owner could not turn an automatic attempt into a permanent lesson');
    const afterTeaching = await request('/api/admin/modelcreator', { token });
    assert.ok(!afterTeaching.body.reports.some(x => x.id === reportRow.id), 'An owner-taught report should leave the open review queue');
    await request('/api/admin/modelcreator/lessons/' + taughtLesson.id, { token, method: 'DELETE' });
    passed.push('visitor model reports, chatbot regeneration, retained attempt history, owner preview and permanent teaching');

    // Exercise the actual owner workflow: upload an STL, attach it to an AI answer,
    // match that answer in customer chat, and load the interactive preview mesh.
    const tetraFaces = [
      [[0, 0, 0], [0, 20, 0], [20, 0, 0]],
      [[0, 0, 0], [20, 0, 0], [0, 0, 20]],
      [[0, 0, 0], [0, 0, 20], [0, 20, 0]],
      [[20, 0, 0], [0, 20, 0], [0, 0, 20]]
    ];
    const tetraStl = Buffer.alloc(84 + tetraFaces.length * 50);
    tetraStl.write('Isaiah 3D audit tetrahedron', 0, 'ascii');
    tetraStl.writeUInt32LE(tetraFaces.length, 80);
    tetraFaces.forEach((face, i) => {
      const offset = 84 + i * 50;
      [0, 0, 1, ...face.flat()].forEach((v, j) => tetraStl.writeFloatLE(v, offset + j * 4));
      tetraStl.writeUInt16LE(0, offset + 48);
    });
    const uploadedModel = await request('/api/admin/ai/model-upload', {
      token, body: { data: 'data:model/stl;base64,' + tetraStl.toString('base64') }
    });
    assert.match(uploadedModel.body.url, /^\/uploads\/[a-f0-9]{24}\.stl$/i, 'AI model upload did not return a saved STL URL');
    const taughtAnswer = await request('/api/admin/ai/kb', {
      token, body: {
        title: 'What is the audit tetrahedron?',
        answer: 'This is the automated AI model attachment test.',
        keywords: 'audit tetrahedron preview',
        category: 'general',
        model_file: uploadedModel.body.url,
        model_name: 'Audit tetrahedron',
        enabled: 1
      }
    });
    assert.ok(taughtAnswer.body.id > 0, 'AI answer with attached STL was not saved');
    const matchedAnswer = await request('/api/assistant', { body: { message: 'What is the audit tetrahedron?' } });
    assert.equal(matchedAnswer.body.model?.id, taughtAnswer.body.id, 'Customer assistant did not return the attached model');
    assert.equal(matchedAnswer.body.model?.name, 'Audit tetrahedron', 'Customer assistant returned the wrong model name');
    const attachedPreview = await request('/api/assistant/model-preview/' + taughtAnswer.body.id, { body: { lod: 'low' } });
    assert.ok(attachedPreview.body instanceof ArrayBuffer && attachedPreview.body.byteLength > 32, 'Attached AI STL preview did not return a mesh');
    await request('/api/admin/ai/kb/' + taughtAnswer.body.id, { token, method: 'DELETE' });
    passed.push('admin STL upload, AI knowledge attachment, customer matching and 3D preview');

    const preview = await request('/api/admin/modelcreator/preview', {
      token, body: { prompt: 'cupcake', draft: { phrase: 'cupcake', arch: 'food', fix_text: '', traits: {}, p: {} } }
    });
    assert.ok(preview.body instanceof ArrayBuffer, 'Preview did not return binary mesh data');
    assert.ok(preview.body.byteLength > 32, 'Preview mesh is empty');
    const view = new DataView(preview.body);
    assert.ok(view.getUint32(0, true) > 0, 'Preview mesh has no vertices');
    assert.ok(view.getUint32(4, true) > 0, 'Preview mesh has no triangles');
    passed.push('Model Creator real 3D preview generation');
    const studio = await request('/api/design/generate', { body: { shape: 'scratch', prompt: 'cupcake', size_mm: 40, detail: 'low', material: 'PLA' } });
    assert.ok(Array.isArray(studio.body.estimate.parts) && studio.body.estimate.parts.length > 0, 'Design Studio estimate returned no model parts');
    assert.equal(studio.body.estimate.dims.length, 3, 'Design Studio estimate returned no dimensions');
    passed.push('customer Design Studio generation and estimates');

    const assistant = await request('/api/assistant', { body: { message: 'What is Isaiah 3D?' } });
    assert.ok(assistant.body && typeof assistant.body === 'object', 'Customer assistant returned invalid data');
    const unmatchedSearch = await request('/api/assistant', { body: { message: 'find me a blorpt' } });
    assert.ok(!unmatchedSearch.body.design && !unmatchedSearch.body.scratch, 'An unmatched product search must not silently create a scratch human');
    passed.push('customer AI assistant and no-silent-scratch catalog search behavior');

    const catalog = await request('/api/products');
    const dragon = catalog.body.items.find(p => p.slug === 'mini-articulated-dragon');
    assert.ok(dragon, 'Seeded product missing from catalog');
    const price = await request('/api/cart/price', { body: { items: [{ product_id: dragon.id, qty: 1, color: 'Blue', quality: 'standard' }] } });
    assert.ok(price.body.subtotal_cents > 0 && price.body.total_cents > 0, 'Cart price calculation failed');
    passed.push('customer catalog selection and cart price');

    assert.equal((await request('/api/requests', { body: { title: 'Audit request', body: 'Temporary smoke test' } })).body.ok, true);
    assert.equal((await request('/api/suggestions', { body: { title: 'Audit suggestion', body: 'Temporary smoke test' } })).body.ok, true);
    passed.push('customer product request and suggestion submissions');
    const requestedStl = Buffer.from([
      'solid audit-request',
      ' facet normal 0 0 1',
      '  outer loop',
      '   vertex 0 0 0',
      '   vertex 1 0 0',
      '   vertex 0 1 0',
      '  endloop',
      ' endfacet',
      'endsolid audit-request'
    ].join('\n'), 'ascii');
    const uploadedRequest = await request('/api/requests', { body: {
      fileName: 'audit-model.stl',
      fileData: 'data:model/stl;base64,' + requestedStl.toString('base64')
    }});
    assert.equal(uploadedRequest.body.ok, true, 'An STL-only model request should be accepted');
    const requestsWithFile = await request('/api/admin/requests', { token });
    const fileRequest = requestsWithFile.body.find((item) => item.title === 'audit model');
    assert.ok(fileRequest?.attachment, 'Admin request list must include the stored STL attachment URL');
    assert.equal(fileRequest.attachment_name, 'audit-model.stl', 'Admin request list must preserve the uploaded filename');
    const storedStl = await fetch(base + fileRequest.attachment);
    assert.equal(storedStl.status, 200, 'Admin download URL must serve the uploaded STL');
    assert.deepEqual(Buffer.from(await storedStl.arrayBuffer()), requestedStl, 'Downloaded STL bytes must match the customer upload');
    const badRequestFile = await request('/api/requests', { body: {
      fileName: 'not-a-model.stl',
      fileData: 'data:model/stl;base64,' + Buffer.from('not an STL model').toString('base64')
    }, allowError: true });
    assert.equal(badRequestFile.response.status, 400, 'Invalid STL uploads must be rejected');
    await request('/api/admin/requests/' + fileRequest.id, { token, method: 'DELETE' });
    const deletedStl = await fetch(base + fileRequest.attachment);
    assert.equal(deletedStl.status, 404, 'Deleting a request must delete its uploaded STL file');
    passed.push('customer STL request upload, admin download, invalid-file rejection and attachment cleanup');

    // Exercise the large-file path across multiple raw binary chunks without
    // allocating a 300 MB fixture. The same endpoints and storage path handle
    // the full advertised size.
    const largeTriangleCount = 21000;
    const largeStl = Buffer.alloc(84 + largeTriangleCount * 50);
    largeStl.write('Isaiah 3D chunked upload regression', 0, 'ascii');
    largeStl.writeUInt32LE(largeTriangleCount, 80);
    for (let i = 0; i < largeTriangleCount; i++) {
      const offset = 84 + i * 50;
      largeStl.writeFloatLE(0, offset); largeStl.writeFloatLE(0, offset + 4); largeStl.writeFloatLE(1, offset + 8);
      for (let j = 0; j < 9; j++) largeStl.writeFloatLE((j % 3) * 10, offset + 12 + j * 4);
      largeStl.writeUInt16LE(0, offset + 48);
    }
    const uploadSession = await request('/api/request-uploads', { body: { fileName: 'chunked-audit.stl', size: largeStl.length } });
    assert.ok(uploadSession.body.id && uploadSession.body.token, 'Chunked upload session was not created');
    assert.ok(uploadSession.body.maxBytes >= 300 * 1024 * 1024, 'Chunked upload endpoint must advertise the 300 MB limit');
    for (let i = 0; i < uploadSession.body.chunkCount; i++) {
      const chunk = largeStl.subarray(i * uploadSession.body.chunkSize, Math.min(largeStl.length, (i + 1) * uploadSession.body.chunkSize));
      const response = await fetch(base + '/api/request-uploads/' + uploadSession.body.id + '/chunks/' + i, {
        method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', 'X-Upload-Token': uploadSession.body.token }, body: chunk
      });
      assert.equal(response.status, 200, 'Chunk ' + i + ' did not upload successfully');
    }
    const completedUpload = await request('/api/request-uploads/' + uploadSession.body.id + '/complete', {
      body: { token: uploadSession.body.token, title: 'Chunked audit model' }
    });
    assert.equal(completedUpload.body.ok, true, 'Chunked STL upload did not complete');
    const chunkedRows = await request('/api/admin/requests', { token });
    const chunkedRow = chunkedRows.body.find((item) => item.title === 'Chunked audit model');
    assert.ok(chunkedRow?.attachment, 'Admin request list did not show the chunked STL');
    const rangeResponse = await fetch(base + chunkedRow.attachment, { headers: { Range: 'bytes=0-83' } });
    assert.equal(rangeResponse.status, 206, 'Large STL download must support byte-range requests');
    assert.deepEqual(Buffer.from(await rangeResponse.arrayBuffer()), largeStl.subarray(0, 84), 'STL range download returned incorrect bytes');
    const completeDownload = await fetch(base + chunkedRow.attachment);
    assert.equal(completeDownload.status, 200, 'Chunked STL download failed');
    assert.deepEqual(Buffer.from(await completeDownload.arrayBuffer()), largeStl, 'Chunked STL download must preserve every byte');
    await request('/api/admin/requests/' + chunkedRow.id, { token, method: 'DELETE' });
    const oversizedSession = await request('/api/request-uploads', { body: { fileName: 'too-large.stl', size: 300 * 1048576 + 1 }, allowError: true });
    assert.equal(oversizedSession.response.status, 400, 'Files above 300 MB must be rejected before upload starts');
    passed.push('multi-chunk STL upload, streamed/range download, byte integrity and 300 MB cap');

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