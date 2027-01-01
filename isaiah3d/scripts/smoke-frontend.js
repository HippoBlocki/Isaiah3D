'use strict';

// Build-time smoke test for the complete browser module graph.
// This runs after npm install/postinstall and build:gen, before Wrangler deploys.
const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const pub = path.join(root, 'public');
const required = [
  'index.html', 'style.css', 'skin.css', 'theme-css.js', 'compute.js',
  'app-feedback.js', 'util.js', 'sitefx.js', 'admin-feedback.js',
  'admin.js', 'viewer.js', 'editor.js', 'modelcreator-ui-feedback.js',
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
for (const [, asset] of html.matchAll(/(?:src|href)="\/([^"]+)"/g)) {
  if (/^(?:style\.css|skin\.css|theme-css\.js|compute\.js|app-feedback\.js)$/.test(asset)
      && !fs.existsSync(path.join(pub, asset))) {
    throw new Error('index.html references a missing frontend file: ' + asset);
  }
}

const appSource = fs.readFileSync(path.join(pub, 'app.js'), 'utf8');
if (!appSource.includes('async function safeNavigate()')
    || !appSource.includes("window.addEventListener('hashchange', () => { void safeNavigate(); })")
    || !appSource.includes('id="route-retry"')) {
  throw new Error('Storefront route recovery smoke test failed: hash navigation must show a retry screen when a page module fails.');
}

const worker = fs.readFileSync(path.join(root, 'cf', 'worker.js'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
if (!worker.includes("path.startsWith('/api/')") || !worker.includes("env.STORE.get(env.STORE.idFromName('main'))")) {
  throw new Error('Cloudflare routing smoke test failed: API requests must reach the primary Store Durable Object.');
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
