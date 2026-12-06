'use strict';
// Bundles lib/browser-gen.js into public/gen-worker.js (the 3D generator that runs in the browser). Run: node scripts/build-gen.js
const esbuild = require('esbuild'); const path = require('path');
esbuild.build({
  entryPoints: [path.join(__dirname, '..', 'lib', 'browser-gen.js')], bundle: true, minify: true, format: 'iife', platform: 'browser', target: 'es2020',
  outfile: path.join(__dirname, '..', 'public', 'gen-worker.js'), define: { global: 'globalThis' },
  alias: { stream: 'stream-browserify', zlib: 'browserify-zlib', util: 'util', assert: 'assert', buffer: 'buffer', events: 'events', string_decoder: 'string_decoder' },
  inject: [path.join(__dirname, 'gen-shim.js')],
}).then(() => console.log('Built public/gen-worker.js')).catch((e) => { console.error(e.message); process.exit(1); });
