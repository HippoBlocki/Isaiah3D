'use strict';
const assert = require('node:assert/strict');
const scratch = require('../lib/scratch');
const core = require('../lib/core');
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
assert.ok(appSource.includes('function mountModelReport('), 'Design Studio must define its report UI synchronously');
assert.ok(appSource.includes("mountModelReport($('#chk'), { res, st })"), 'Every generated preview must mount the report UI');
assert.ok(!appSource.includes("import('./modelcreator-ui.js')"), 'Customer report UI must not depend on a delayed dynamic import');
assert.ok(appSource.includes("This isn't what I wanted"), 'Customer-facing flag button label is missing');
assert.ok(reportServer.includes("app.post('/api/design/report'"), 'Report submission endpoint is missing');

for (const item of cases) {
  const slug = item.subject;
  const g = scratch.generate(item.prompt, []);
  assert.equal(g.arch, item.arch, item.prompt + ': wrong body plan');
  assert.equal(g.subject, item.subject, item.prompt + ': wrong subject');
  assert.ok(g.parts.length >= 5, item.prompt + ': too few geometry parts');
  if (item.subject === 'castle') {
    const coneCount = g.parts.filter(p => p[0] === 'n').length;
    assert.ok(coneCount >= 5, 'Castle should retain its four corner caps and central tower cap');
  }
  const mesh = buildMesh({ parts: g.parts, cuts: g.cuts, shape: 'scratch', tier: 'low' });
  // Exercise the same scaling/parts path used by server.js shapeJob().
  const spec = { shape: 'scratch', prompt: item.prompt, size_mm: 80, detail: 'high', material: 'PLA' };
  const estimate = core.estimate(spec);
  const coreParts = core.partsFor({ shape: 'scratch', prompt: item.prompt }).parts;
  console.log(item.prompt + ': core source parts match direct generator=' + (JSON.stringify(coreParts) === JSON.stringify(g.parts)));
  if (item.subject === 'human') console.log('HUMAN ESTIMATED PRIMITIVES=' + JSON.stringify(estimate.parts));
  const base = coreParts[0];
  const scale = estimate.parts[0][4] / base[4];
  const off = [
    estimate.parts[0][1] - scale * base[1],
    estimate.parts[0][2] - scale * base[2],
    estimate.parts[0][3] - scale * base[3],
  ];
  const productionMesh = buildMesh({ parts: estimate.parts, cuts: estimate.cuts, shape: 'scratch', s: scale, off, tier: 'medium' });
  assert.ok(productionMesh.length > 0, item.prompt + ': production preview path returned no mesh');
  const productionComponents = meshComponentSizes(productionMesh);
  if (item.subject === 'human') {
    const groups = {
      body: [0, 1, 6, 7, 8],
      legs: [2, 3, 4, 5],
      arms: Array.from({ length: 10 }, (_, i) => i + 9),
      base: [19],
      bodyLegs: [0, 1, 2, 3, 4, 5, 6, 7, 8],
      bodyArms: [0, 1, 6, 7, 8, ...Array.from({ length: 10 }, (_, i) => i + 9)],
      bodyLegsBase: [0, 1, 2, 3, 4, 5, 6, 7, 8, 19],
      bodyArmsBase: [0, 1, 6, 7, 8, ...Array.from({ length: 10 }, (_, i) => i + 9), 19],
      bodyAll: estimate.parts.map((_, i) => i).filter(i => i !== 19),
    };
    const noArmsIds = estimate.parts.map((_, i) => i).filter(i => i < 9 || i > 18);
    const noLegsIds = estimate.parts.map((_, i) => i).filter(i => i < 2 || i > 5);
    const noArmsMesh = buildMesh({ parts: noArmsIds.map(i => estimate.parts[i]), shape: 'scratch', tier: 'medium' });
    const noLegsMesh = buildMesh({ parts: noLegsIds.map(i => estimate.parts[i]), shape: 'scratch', tier: 'medium' });
    fs.writeFileSync('/tmp/modelcreator-human-no-arms.png', render.renderPng(noArmsMesh, { color: '#2f6bff', yaw: 0.7, pitch: 0.32, size: 520, stage: true }));
    fs.writeFileSync('/tmp/modelcreator-human-no-legs.png', render.renderPng(noLegsMesh, { color: '#2f6bff', yaw: 0.7, pitch: 0.32, size: 520, stage: true }));
    const counts = {};
    for (const [name, ids] of Object.entries(groups)) {
      const F = buildMesh({ parts: ids.map(i => estimate.parts[i]), shape: 'scratch', tier: 'medium' });
      counts[name] = meshComponentSizes(F);
    }
    console.log('HUMAN SUBASSEMBLY COMPONENTS=' + JSON.stringify(counts));
  }
  fs.writeFileSync('/tmp/modelcreator-production-' + slug + '.png', render.renderPng(productionMesh, { color: '#2f6bff', yaw: 0.7, pitch: 0.32, size: 520, stage: true }));
  console.log(item.prompt + ': production dims=' + estimate.dims.join('x') + ' mm, scale=' + scale.toFixed(4) + ', offset=' + off.map(x=>x.toFixed(2)).join(',') + ', components=' + productionComponents.join(','));
  assert.equal(productionComponents.length, 1, item.prompt + ': production preview path contains detached parts (' + productionComponents.join(',') + ' triangles)');
  assert.ok(mesh.length > 0, item.prompt + ': generated an empty mesh');
  const components = meshComponentSizes(mesh);
  fs.writeFileSync('/tmp/modelcreator-' + slug + '.png', render.renderPng(mesh, { color: '#2f6bff', yaw: -Math.PI / 2 + 0.55, pitch: 0.3, size: 420, stage: true }));
  assert.equal(components.length, 1, item.prompt + ': mesh contains detached floating geometry (' + components.join(', ') + ' triangles)');
  console.log(item.prompt + ': ' + g.parts.length + ' primitives, ' + mesh.length / 9 + ' triangles, one connected mesh');
}
console.log('All three Model Creator geometry regression tests passed.');
