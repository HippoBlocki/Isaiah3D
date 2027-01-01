'use strict';

// Build-time smoke test for the complete browser module graph.
// This runs after npm install/postinstall and build:gen, before Wrangler deploys.
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const pub = path.join(root, 'public');
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const wranglerConfig = JSON.parse(fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8'));
if (packageJson.scripts?.deploy !== 'wrangler deploy'
    || wranglerConfig.build?.command !== 'npm run build:gen && npm run test:frontend') {
  throw new Error('Deployment safety check failed: Wrangler itself must rebuild assets and pass frontend smoke tests before every deploy.');
}
const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
const dockerCopy = dockerfile.indexOf('COPY . .');
const dockerInstall = dockerfile.indexOf('RUN npm ci');
const dockerBuild = dockerfile.indexOf('npm run build:gen');
const dockerSmoke = dockerfile.indexOf('npm run test:frontend');
const dockerPrune = dockerfile.indexOf('npm prune --omit=dev --ignore-scripts');
if (dockerCopy < 0 || dockerInstall < dockerCopy || dockerBuild < dockerInstall
    || dockerSmoke < dockerBuild || dockerPrune < dockerSmoke) {
  throw new Error('Container deployment safety check failed: Fly images must copy the bundled sources, build and smoke-test assets, then prune development tools.');
}
const required = [
  'index.html', 'style.css', 'skin.css', 'theme-css.js', 'compute.js', 'app.js',
  'admin.js', 'modelcreator-ui.js', 'app-feedback.js', 'util.js', 'sitefx.js', 'admin-feedback.js',
  'viewer.js', 'editor.js', 'modelcreator-ui-feedback.js',
  'gen-worker.js', 'vendor/three.module.js', 'english-lexicon.json',
  'fonts/inter-latin-400-normal.woff2', 'fonts/inter-latin-500-normal.woff2',
  'fonts/inter-latin-600-normal.woff2', 'fonts/inter-latin-700-normal.woff2',
  'fonts/space-grotesk-latin-500-normal.woff2', 'fonts/space-grotesk-latin-700-normal.woff2',
];

const missing = required.filter((file) => !fs.existsSync(path.join(pub, file)));
if (missing.length) {
  console.error('Frontend asset check failed. Missing files:', missing.join(', '));
  process.exit(1);
}

const html = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');
if (!html.includes('<div id="app">')
    || !html.includes('data-boot-loading="1"')
    || !html.includes('window.__BOOT_FALLBACK_TIMER')
    || !html.includes('}, 20000);')
    || !html.includes('id="boot-static-retry"')
    || !html.includes('<script type="module" src="/app-feedback.js"></script>')
    || html.indexOf('/theme-css.js') > html.indexOf('/app-feedback.js')
    || html.indexOf('/compute.js') > html.indexOf('/app-feedback.js')) {
  throw new Error('Homepage shell check failed: startup files or the static loading fallback are missing or out of order.');
}
for (const [, asset] of html.matchAll(/(?:src|href)="\/([^"]+)"/g)) {
  if (/^(?:style\.css|skin\.css|theme-css\.js|compute\.js|app-feedback\.js)$/.test(asset)
      && !fs.existsSync(path.join(pub, asset))) {
    throw new Error('index.html references a missing frontend file: ' + asset);
  }
}

const appSource = fs.readFileSync(path.join(pub, 'app.js'), 'utf8');
if (!appSource.includes('async function safeNavigate()')
    || !appSource.includes("window.addEventListener('hashchange', safeNavigate)")
    || !appSource.includes('id="route-retry"')) {
  throw new Error('Route recovery check failed: lazy-loaded page errors must show a retry option.');
}
const storageAccessLines = appSource.split(String.fromCharCode(10)).filter((line) =>
  line.includes('sessionStorage.getItem(')
  || line.includes('sessionStorage.setItem(')
  || line.includes('sessionStorage.removeItem(')
);
if (!appSource.includes('const safeSessionGet =')
    || !appSource.includes('const safeSessionSet =')
    || storageAccessLines.some((line) => !line.includes('window.sessionStorage.'))) {
  throw new Error('Startup storage check failed: browser storage access must be guarded when privacy settings block sessionStorage.');
}
const editorSource = fs.readFileSync(path.join(pub, 'editor.js'), 'utf8');
if (!editorSource.includes('const safeRemoveSession =')
    || /(?<!window\.)sessionStorage\.removeItem\(/.test(editorSource)) {
  throw new Error('Site editor storage check failed: editor cleanup must not throw when browser storage is blocked.');
}
if (!editorSource.includes('id="pdel"')
    || !editorSource.includes("draft.edits[key] = { ...(draft.edits[key] || {}), t: '' }")
    || !editorSource.includes('if (t !== key) o.t = t;')
    || !editorSource.includes("v.t === '' ? '(deleted text)'")
    || !editorSource.includes("api('/admin/site-config', { method: 'PUT'")) {
  throw new Error('Site editor text-edit check failed: text must be editable, explicitly deletable, and save empty text values.');
}
const siteConfigSource = fs.readFileSync(path.join(root, 'lib', 'siteconfig.js'), 'utf8');
if (!siteConfigSource.includes('CREATE TABLE IF NOT EXISTS site_config')
    || !siteConfigSource.includes("write('theme', next.theme)")
    || !siteConfigSource.includes("write('edits', next.edits)")
    || !siteConfigSource.includes("write('layout', next.layout)")
    || !siteConfigSource.includes('INSERT INTO site_history')) {
  throw new Error('Site editor persistence check failed: theme, text, and layout changes must be written to the database and versioned.');
}
const computeSource = fs.readFileSync(path.join(pub, 'compute.js'), 'utf8');
if (!computeSource.includes('const JOB_TIMEOUT_MS = 120000')
    || !computeSource.includes('waiting.set(id, { res, rej, worker, timer })')
    || !computeSource.includes('clearTimeout(job.timer)')
    || !computeSource.includes('workerRestarts[index] >= 1')
    || !computeSource.includes('workerUnavailable[index] = true')
    || !computeSource.includes('replaceWorker(index, worker)')) {
  throw new Error('3D worker recovery check failed: jobs must time out, replace a stuck Worker once, and stop retry loops.');
}

// Assert that versioned browser entry files are the exact products of the current
// source files. Existing files alone are not enough: an old generated file can
// otherwise pass the existence check and be published over newer source code.
function replaceExactly(source, from, to, label) {
  const count = source.split(from).length - 1;
  if (count !== 1) throw new Error(label + ': expected one source reference, found ' + count);
  return source.replace(from, to);
}
const adminSource = fs.readFileSync(path.join(pub, 'admin.js'), 'utf8');
const modelCreatorSource = fs.readFileSync(path.join(pub, 'modelcreator-ui.js'), 'utf8');
const newline = String.fromCharCode(10);
const expectedApp = '/* Versioned customer entry for the automatic model feedback loop. */' + newline
  + replaceExactly(appSource, "import('./admin.js')", "import('./admin-feedback.js')", 'customer admin import');
const expectedAdmin = '/* Versioned admin entry for the automatic model feedback loop. */' + newline
  + replaceExactly(adminSource, "import('./modelcreator-ui.js')", "import('./modelcreator-ui-feedback.js')", 'admin Model Creator import');
const expectedModelCreator = '/* Versioned Model Creator module for the automatic model feedback loop. */' + newline + modelCreatorSource;
for (const [file, expected] of [
  ['app-feedback.js', expectedApp],
  ['admin-feedback.js', expectedAdmin],
  ['modelcreator-ui-feedback.js', expectedModelCreator],
]) {
  const actual = fs.readFileSync(path.join(pub, file), 'utf8');
  if (actual !== expected) throw new Error('Generated frontend asset is out of sync with its source: ' + file);
}

const worker = fs.readFileSync(path.join(root, 'cf', 'worker.js'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
if (!worker.includes("path === '/'")
    || !worker.includes("path.startsWith('/api/')")
    || !worker.includes("env.STORE.get(env.STORE.idFromName('main'))")) {
  throw new Error('Cloudflare routing smoke test failed: API requests must reach the primary Store Durable Object.');
}
if (!worker.includes('retrying once')
    || !worker.includes('Retry-After')
    || !worker.includes('status: 503')) {
  throw new Error('Cloudflare asset recovery check failed: transient static-asset errors need a bounded retry and a clear 503 response.');
}
if (!worker.includes("const storeResponse = await env.STORE.get(env.STORE.idFromName('main')).fetch(request)")
    || !worker.includes("new URL('/index.html', request.url)")
    || !worker.includes('X-Isaiah3D-Static-Fallback')
    || !worker.includes('Store temporarily unavailable')) {
  throw new Error('Cloudflare homepage recovery check failed: a failed root request must fall back to the static startup shell when available.');
}
if (!worker.includes('A missing static file must remain a real 404')
    || !worker.includes('return assetResponse;')
    || worker.includes('if (assetResponse.status !== 404) return assetResponse')) {
  throw new Error('Cloudflare static routing check failed: missing JS/CSS assets must remain 404s instead of falling through to the SPA HTML page.');
}
if (!worker.includes("server.once('listening'")
    || !worker.includes("within 10 seconds")
    || !worker.includes("server.close(() => {})")
    || !worker.includes("clearTimeout(timer)")) {
  throw new Error('Cloudflare server startup check failed: a stalled Node listener must time out and close before retrying.');
}
for (const route of ["app.get('/api/store'", "app.get('/api/home'"]) {
  if (!server.includes(route)) throw new Error('Store API route is missing: ' + route);
}

(async () => {
  // Bundle the actual browser entry points in memory. This catches syntax errors,
  // missing relative imports, and broken lazy-loaded admin/3D/editor modules.
  await esbuild.build({
    entryPoints: [
      path.join(pub, 'app-feedback.js'),
      path.join(pub, 'admin-feedback.js'),
      path.join(pub, 'viewer.js'),
      path.join(pub, 'editor.js'),
      path.join(pub, 'modelcreator-ui-feedback.js'),
    ],
    bundle: true,
    write: false,
    outdir: '/tmp/isaiah3d-frontend-smoke',
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    external: ['/util.js', '/sitefx.js'],
    logLevel: 'silent',
  });

  // Also parse classic scripts and the generated Web Worker.
  for (const file of ['theme-css.js', 'compute.js', 'gen-worker.js', 'admin.js']) {
    const source = fs.readFileSync(path.join(pub, file), 'utf8');
    await esbuild.transform(source, { loader: 'js', target: 'es2022', logLevel: 'silent' });
  }
  console.log('Isaiah 3D frontend smoke test passed: entry points, lazy imports, assets, and Store routing.');
})().catch((error) => {
  console.error('Frontend smoke test failed:', error);
  process.exitCode = 1;
});
