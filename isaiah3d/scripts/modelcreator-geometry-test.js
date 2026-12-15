'use strict';
const assert = require('node:assert/strict');
const scratch = require('../lib/scratch');
const { buildMesh } = require('../lib/sdf');
const render = require('../lib/render');
const fs = require('node:fs');

function meshComponentSizes(F) {
  const ids = new Map(), parent = [], triRoot = [];
  const get = (x, y, z) => {
    const key = [x, y, z].map(v => Math.round(v * 10000)).join(',');
    let id = ids.get(key);
    if (id === undefined) { id = parent.length; ids.set(key, id); parent.push(id); }
    return id;
  };
  const find = x => {
    while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; }
    return x;
  };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
  for (let i = 0; i < F.length; i += 9) {
    const a = get(F[i], F[i + 1], F[i + 2]);
    const b = get(F[i + 3], F[i + 4], F[i + 5]);
    const c = get(F[i + 6], F[i + 7], F[i + 8]);
    join(a, b); join(a, c); triRoot.push(a);
  }
  const sizes = new Map();
  for (const v of triRoot) { const root = find(v); sizes.set(root, (sizes.get(root) || 0) + 1); }
  return [...sizes.values()].sort((a, b) => b - a);
}

const cases = [
  { prompt: 'Create a cat', arch: 'quad', subject: 'cat' },
  { prompt: 'Create a castle', arch: 'building', subject: 'castle' },
  { prompt: 'Create a human', arch: 'upright', subject: 'human' },
];

const appSource = fs.readFileSync(require.resolve('../public/app.js'), 'utf8');
const reportServer = fs.readFileSync(require.resolve('../lib/modelcreator.js'), 'utf8');
assert.match(appSource, /function mountModelReport\\(/, 'Design Studio must define its report UI synchronously');
assert.match(appSource, /mountModelReport\\(\\$\\('#chk'\\), \\{ res, st \\}\\)/, 'Every generated preview must mount the report UI');
assert.doesNotMatch(appSource, /import\\(['\"]\\.\\/modelcreator-ui\\.js['\"]\\)/, 'Customer report UI must not depend on a delayed dynamic import');
assert.match(appSource, /This isn't what I wanted/, 'Customer-facing flag button label is missing');
assert.match(reportServer, /app\\.post\\(['\"]\\/api\\/design\\/report['\"]/, 'Report submission endpoint is missing');

for (const item of cases) {
  const g = scratch.generate(item.prompt, []);
  assert.equal(g.arch, item.arch, item.prompt + ': wrong body plan');
  assert.equal(g.subject, item.subject, item.prompt + ': wrong subject');
  assert.ok(g.parts.length >= 5, item.prompt + ': too few geometry parts');
  if (item.subject === 'castle') {
    const coneCount = g.parts.filter(p => p[0] === 'n').length;
    assert.ok(coneCount >= 5, 'Castle should retain its four corner caps and central tower cap');
  }
  const mesh = buildMesh({ parts: g.parts, cuts: g.cuts, shape: 'scratch', tier: 'low' });
  assert.ok(mesh.length > 0, item.prompt + ': generated an empty mesh');
  const components = meshComponentSizes(mesh);
  const slug = item.subject;
  fs.writeFileSync('/tmp/modelcreator-' + slug + '.png', render.renderPng(mesh, { color: '#2f6bff', yaw: -Math.PI / 2 + 0.55, pitch: 0.3, size: 420, stage: true }));
  assert.equal(components.length, 1, item.prompt + ': mesh contains detached floating geometry (' + components.join(', ') + ' triangles)');
  console.log(item.prompt + ': ' + g.parts.length + ' primitives, ' + mesh.length / 9 + ' triangles, one connected mesh');
}
console.log('All three Model Creator geometry regression tests passed.');
