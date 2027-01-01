'use strict';
const assert = require('node:assert/strict');

// Import Model Creator before core to reproduce the circular dependency. Core
// must not initialize Model Creator while that module is still being exported.
const modelCreatorStartupErrors = [];
const originalConsoleError = console.error;
console.error = (...args) => {
  const message = args.map(value => String(value)).join(' ');
  if (message.includes('Model creator tables:')) {
    modelCreatorStartupErrors.push(message);
    return;
  }
  return originalConsoleError(...args);
};
let scratch, modelcreator, core, buildMesh, RES, render;
try {
  scratch = require('../lib/scratch');
  modelcreator = require('../lib/modelcreator');
  core = require('../lib/core');
  ({ buildMesh, RES } = require('../lib/sdf'));
  render = require('../lib/render');
} finally {
  console.error = originalConsoleError;
}
assert.equal(modelCreatorStartupErrors.length, 0,
  'Importing Model Creator before core must not trigger a circular initialization error: ' + modelCreatorStartupErrors.join('; '));
assert.equal(typeof modelcreator.init, 'function', 'Model Creator must finish exporting its initializer');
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
  { prompt: 'Create a human holding a dragon', arch: 'upright', subject: 'human + dragon', relation: 'holding', subjects: ['human', 'dragon'] },
  { prompt: 'Create a human eating an apple', arch: 'upright', subject: 'human + apple', relation: 'eating', subjects: ['human', 'apple'] },
  { prompt: 'Create a snake eating an apple', arch: 'serpent', subject: 'snake + apple', relation: 'eating', subjects: ['snake', 'apple'] },
  { prompt: 'Create a human beside a robot', arch: 'upright', subject: 'human + robot', relation: 'with', subjects: ['human', 'robot'] },
  { prompt: 'Create a human beside a dragon', arch: 'upright', subject: 'human + dragon', relation: 'with', subjects: ['human', 'dragon'] },
  { prompt: 'Create a human riding a horse', arch: 'quad', subject: 'horse + human', relation: 'riding', subjects: ['horse', 'human'] },
  { prompt: 'Create a dragon', arch: 'quad', subject: 'dragon' },
  { prompt: 'Create an elephant', arch: 'quad', subject: 'elephant', species: 'elephant' },
  { prompt: 'Create a giraffe', arch: 'quad', subject: 'giraffe', species: 'giraffe' },
  { prompt: 'Create a rabbit', arch: 'quad', subject: 'rabbit', species: 'rabbit' },
  { prompt: 'Create a horse', arch: 'quad', subject: 'horse', species: 'horse' },
  { prompt: 'Create a turtle', arch: 'quad', subject: 'turtle', species: 'turtle' },
  { prompt: 'Create Yoshi', arch: 'upright', subject: 'yoshi' },
  { prompt: 'Create Charizard', arch: 'quad', subject: 'charizard' },
  { prompt: 'Create Bowser', arch: 'quad', subject: 'bowser' },
  { prompt: 'Create Eevee', arch: 'quad', subject: 'eevee' },
  { prompt: 'Create Yoshi eating an apple', arch: 'upright', subject: 'yoshi + apple', relation: 'eating', subjects: ['yoshi', 'apple'] },
  { prompt: 'Create a Yoshi egg', arch: 'food', subject: 'egg' },
  { prompt: 'Create Mario beside Donkey Kong', arch: 'upright', subject: 'mario + donkeykong', relation: 'with', subjects: ['mario', 'donkeykong'] },
  { prompt: 'Create Harry Potter holding a book', arch: 'upright', subject: 'harrypotter' },
  { prompt: 'Create Frodo Baggins riding a horse', arch: 'quad', subject: 'horse + frodobaggins', relation: 'riding', subjects: ['horse', 'frodobaggins'] },
  { prompt: 'Create a blorpt', arch: 'generic', subject: 'blorpt' },
  { prompt: 'Create an owl wearing goggles and a cape', arch: 'bird', subject: 'owl' },
  { prompt: 'Create a robot holding a wrench and wearing a helmet', arch: 'upright', subject: 'robot + wrench', relation: 'holding', subjects: ['robot', 'wrench'] },
  { prompt: 'Create a crab with eight legs and two claws', arch: 'insect', subject: 'crab' },
  { prompt: 'Create a peacock', arch: 'bird', subject: 'peacock' },
  { prompt: 'Create an opah', arch: 'fish', subject: 'opah' },
  { prompt: 'Create a dragon beside a giant spider', arch: 'quad', subject: 'dragon + spider', relation: 'with', subjects: ['dragon', 'spider'] },
];

// Defining details must be present in generated geometry, not merely acknowledged in text.
const harry = scratch.generate('Create Harry Potter with his forehead scar', []);
assert.equal(harry.unknown.length, 0, 'Harry Potter should be recognized');
assert.ok(harry.parts.some(p => p[0] === 'k'), 'Harry Potter scar should add a visible raised geometry feature');
assert.ok(harry.blueprint.builtFeatures.some(n => /forehead scar/i.test(n)), 'Harry Potter scar should be recorded as a generated feature');
const spiralWand = scratch.generate('Create Harry Potter holding a wand with twisting spirals to the top and a place to grip it', []);
assert.equal(spiralWand.unknown.length, 0, 'Harry Potter and wand should both be recognized');
assert.ok(spiralWand.blueprint.builtFeatures.some(n => /spiral wand detail/i.test(n)), 'Wand should have a raised spiral running up its shaft');
assert.ok(spiralWand.blueprint.builtFeatures.some(n => /textured wand grip/i.test(n)), 'Wand should have a distinct grip');
const komodo = scratch.generate('Create a comoto dragon with its tongue and four legs', []);
assert.equal(komodo.unknown.length, 0, 'Common misspelling "comoto dragon" should resolve to Komodo dragon');
assert.equal(komodo.blueprint.subjects[0], 'komodo', 'Komodo dragon should use its own recognized subject');
assert.ok(komodo.blueprint.builtFeatures.some(n => /visible tongue/i.test(n)), 'Komodo dragon should have a visible tongue');
assert.ok(komodo.parts.length > 20, 'Komodo dragon should include a complete body and limb geometry');
const appSource = fs.readFileSync(require.resolve('../public/app.js'), 'utf8');
const reportServer = fs.readFileSync(require.resolve('../lib/modelcreator.js'), 'utf8');
assert.ok(appSource.includes('function mountModelReport('), 'Design Studio must define its report UI synchronously');
assert.ok(appSource.includes("mountModelReport($('#model-report'), { res, st, onRetry: retryWithFeedback })"), 'Every generated preview must mount the report UI and automatic correction retry directly below the preview');
assert.ok(!appSource.includes("import('./modelcreator-ui.js')"), 'Customer report UI must not depend on a delayed dynamic import');
assert.ok(appSource.includes("This isn't what I wanted"), 'Customer-facing flag button label is missing');
assert.ok(appSource.includes('await onRetry(note, report.attempt?.prompt || \'\')'), 'Submitting a model report must reuse the server-saved revision prompt');
assert.ok(appSource.includes('onRetry: retryWithFeedback'), 'Design Studio must connect model reports to the revised-generation flow');
assert.ok(appSource.includes('mountModelReport(reportHost'), 'Scratch models generated in the shopping chat must also have a flag control');
assert.ok(appSource.includes('onRetry: async (_note, attemptPrompt)'), 'Chatbot model reports must automatically request and display a revised assistant model');
const modelcreatorUiSource = fs.readFileSync(require.resolve('../public/modelcreator-ui.js'), 'utf8');
const indexSource = fs.readFileSync(require.resolve('../public/index.html'), 'utf8');
const feedbackAppSource = fs.readFileSync(require.resolve('../public/app-feedback.js'), 'utf8');
const feedbackAdminSource = fs.readFileSync(require.resolve('../public/admin-feedback.js'), 'utf8');
const feedbackUiSource = fs.readFileSync(require.resolve('../public/modelcreator-ui-feedback.js'), 'utf8');
assert.ok(indexSource.includes('src="/app-feedback.js"'), 'Homepage must load the versioned chatbot module');
assert.ok(feedbackAppSource.includes("import('./admin-feedback.js')"), 'Versioned chatbot must load the versioned admin module');
assert.ok(feedbackAppSource.includes('onRetry: async'), 'Versioned chatbot must include automatic model regeneration');
assert.ok(feedbackAdminSource.includes("import('./modelcreator-ui-feedback.js')"), 'Versioned admin must load the versioned teaching panel');
assert.ok(feedbackUiSource.includes('data-attempt-view'), 'Versioned teaching panel must include the attempt preview UI');
assert.ok(reportServer.includes('CREATE TABLE IF NOT EXISTS model_report_attempts'), 'Every automatic improvement attempt must be saved as separate history');
assert.ok(reportServer.includes("reports/:id/preview"), 'The owner must be able to preview the attempted model');
assert.ok(modelcreatorUiSource.includes('data-attempt-view'), 'The owner panel must expose a 3D preview of the automatic attempt');
assert.ok(modelcreatorUiSource.includes('attempt_history'), 'The owner panel must preserve previous attempts for the same report');
const dragonBase = scratch.generate('Create a dragon', []);
const correction = modelcreator.correctionPlan('Create a dragon', 'The dragon is missing its wings and the tail is too short', 1, dragonBase);
assert.ok(correction.directives.includes('two wings'), 'Feedback that wings are missing should restore two wings');
assert.ok(correction.directives.includes('long curved tail'), 'Feedback that the tail is too short should lengthen it');
const dragonImproved = scratch.generate(correction.prompt, []);
assert.equal(dragonImproved.unknown.length, 0, 'The attempted dragon must remain recognized');
assert.ok(dragonImproved.parts.filter(p => p[0] === 'w').length >= 4, 'The corrected dragon must have visible wing membranes');
const correctionAgain = modelcreator.correctionPlan('Create a dragon', 'The dragon is missing its wings and the tail is too short. The wings are still too small.', 2, dragonBase);
assert.notEqual(correctionAgain.prompt, correction.prompt, 'A repeated report must produce a different attempt');
assert.ok(correctionAgain.prompt.includes('larger more visible wings'), 'A repeated report should make the specifically reported wings more visible');
assert.ok(correctionAgain.prompt.includes('clearly visible and well-defined wings'), 'A repeat report should add a second targeted wing improvement');
assert.ok(correctionAgain.prompt.includes('long curved tail'), 'The original short-tail correction should be preserved');
assert.ok(!correctionAgain.prompt.includes('oversized'), 'Repeated feedback must not blindly enlarge unrelated geometry');
const unknownHeld = scratch.generate('Create a person holding gizmo', []);
assert.ok(unknownHeld.unknown.includes('gizmo'), 'An unrecognized held item should be reported as an unknown word');
scratch.ACC.set('gizmo', { kind: 'held', at: 'hand', shape: 'box' });
const knownHeld = scratch.generate('Create a person holding gizmo', []);
assert.ok(!knownHeld.unknown.includes('gizmo'), 'Teaching a held object should remove it from the unknown-word list');
assert.ok(knownHeld.parts.length > unknownHeld.parts.length, 'A learned held object should add geometry to the person model');
scratch.ACC.delete('gizmo');
scratch.LEX.set('flibbertigibbet', { arch: 'vessel', preset: { kind: 'boat' }, name: 'flibbertigibbet', word: 'flibbertigibbet' });
const knownSubject = scratch.generate('Create a flibbertigibbet', []);
assert.equal(knownSubject.arch, 'vessel', 'A learned subject word should use its selected body plan');
assert.ok(!knownSubject.unknown.includes('flibbertigibbet'), 'A learned subject word should no longer be reported as unknown');
scratch.LEX.delete('flibbertigibbet');
const sdfSource = fs.readFileSync(require.resolve('../lib/sdf.js'), 'utf8');
const browserGenSource = fs.readFileSync(require.resolve('../lib/browser-gen.js'), 'utf8');
const artWorkerSource = fs.readFileSync(require.resolve('../lib/artworker.js'), 'utf8');
assert.ok(sdfSource.includes("tier = 'high'"), 'New production meshes must default to high geometric detail');
assert.ok(browserGenSource.includes("tier: w.tier || 'high'"), 'Browser preview rendering must default to high geometric detail');
assert.ok(artWorkerSource.includes("tier: w.tier || 'high'"), 'Server preview rendering must default to high geometric detail');
assert.ok(RES[2] >= 180 && RES[3] >= 220, 'High and Ultra detail must use the denser geometry sampling grid');
const computeSource = fs.readFileSync(require.resolve('../public/compute.js'), 'utf8');
assert.ok(computeSource.includes("const CACHE_VERSION = 'i3d-gen-v4'") && computeSource.includes('JSON.stringify([CACHE_VERSION, job.file, job.data])'), 'Browser generation cache must include a version in its name and cache key so old previews cannot override updated model code');
assert.ok(reportServer.includes("app.post('/api/design/report'"), 'Report submission endpoint is missing');
const aiKbSource = fs.readFileSync(require.resolve('../lib/aikb.js'), 'utf8');
const assistantSource = fs.readFileSync(require.resolve('../lib/assistant.js'), 'utf8');
const adminSource = fs.readFileSync(require.resolve('../public/admin.js'), 'utf8');
const serverSource = fs.readFileSync(require.resolve('../server.js'), 'utf8');
const coreSource = fs.readFileSync(require.resolve('../lib/core.js'), 'utf8');
assert.ok(!coreSource.includes("require('./modelcreator').init"), 'Core must not initialize Model Creator during module loading');
assert.ok(serverSource.includes('modelcreator.init(db, q);') && serverSource.includes('modelcreator.install(app'),
  'Server must initialize Model Creator after its dependencies load and before installing routes');
const customerAppSource = fs.readFileSync(require.resolve('../public/app.js'), 'utf8');
assert.ok(customerAppSource.includes("detail: 'high'"), 'The customer Design Studio must default to High detail');
assert.ok(serverSource.includes("? b.detail : 'high'"), 'The server must default new design specifications to High detail');
assert.ok(serverSource.includes("? spec.detail : 'high'"), 'STL generation must default to High detail when no level is selected');
assert.ok(serverSource.includes("tier: 'high'"), 'Product artwork previews must use High detail by default');
assert.ok(serverSource.includes("lod === 'low' ? 'low' : 'high'"), 'Normal production previews must use High detail');
const scratchBuilderSource = fs.readFileSync(require.resolve('../lib/scratch-build2.js'), 'utf8');
assert.ok(scratchBuilderSource.toLowerCase().includes('neutral placeholder'), 'Unknown subjects must use the neutral placeholder builder, not the human builder');
assert.ok(scratchBuilderSource.includes('function generic(o, bp, M)'), 'Unknown subjects must have their own generic body builder');
assert.ok(serverSource.includes('function removeProducts(ids)'), 'Product deletion must use the shared cleanup routine');
assert.ok(serverSource.includes("DELETE FROM recent_prints WHERE product_id=?"), 'Deleting a product must remove its recent-print entries');
assert.ok(serverSource.includes("DELETE FROM reviews WHERE product_id=?"), 'Deleting a product must remove its reviews');
assert.ok(serverSource.includes("DELETE FROM ai_learn WHERE product_id=?"), 'Deleting a product must clear learned references');
assert.ok(serverSource.includes("UPDATE bundles SET active=0 WHERE id=?"), 'Bundles containing deleted products must be hidden');
assert.ok(serverSource.includes("res.set('Cache-Control', 'no-store')"), 'The public product list must not keep deleted items in a browser/CDN cache');
assert.ok(adminSource.includes("if (r) location.hash = '#/admin/products';"), 'Admin product deletion must not navigate as if deletion worked when it failed');
assert.ok(adminSource.includes('data-product-delete="${p.id}"'), 'Every admin product row must show a trash-can delete control');
assert.ok(adminSource.includes('Permanently delete'), 'Product deletion must clearly confirm permanent removal before proceeding');
assert.ok(adminSource.includes('api("/admin/products/" + p.id, { method: "DELETE" })'), 'The product trash-can control must call the permanent product delete endpoint');

assert.ok(aiKbSource.includes('model_file') && aiKbSource.includes('model_name'), 'AI knowledge entries must store optional model attachments');
assert.ok(assistantSource.includes('res.model = { id: hit.id, name: hit.model_name || hit.title }'), 'Knowledge answers must return their attached model');
assert.ok(adminSource.includes("api('/admin/ai/model-upload'"), 'AI teaching UI must upload attached STL models');
assert.ok(serverSource.includes("req.path.includes('/model-upload')"), 'STL uploads must use the larger bounded JSON parser');
assert.ok(serverSource.includes('model_file, model_name, enabled })'), 'AI knowledge export must preserve model attachments');
assert.ok(appSource.includes('addAssistantModelPreview(d, box, data)'), 'Customer chat must render attached model previews');
assert.ok(serverSource.includes("app.post('/api/assistant/model-preview/:id'"), 'Public chat model preview endpoint is missing');
assert.ok(fs.readFileSync(require.resolve('../lib/sdf.js'), 'utf8').includes("if (shape === 'scratch') return L;"), 'Scratch meshes must not receive the mesh engine\'s default human-shaped extras');
const productSearchStart = assistantSource.indexOf('// default: product search');
assert.ok(productSearchStart >= 0, 'Assistant product-search path must exist');
assert.ok(!assistantSource.slice(productSearchStart).includes('scratchConcept('), 'A failed product search must not silently generate a scratch model');




assert.ok(scratch.catalogCount >= 1000, 'The built-in model catalogue must contain at least 1,000 unique vocabulary entries');
const expandedCases = [
  ['Create a helicopter', 'craft'],
  ['Create a pickup', 'vehicle'],
  ['Create a mansion', 'building'],
  ['Create a shoebill', 'bird'],
  ['Create an opah', 'fish'],
  ['Create a scorpionfly', 'insect'],
  ['Create a panda', 'quad'],
  ['Create a zebra', 'quad'],
  ['Create a tortoise', 'quad'],
  ['Create a platypus', 'quad'],
  ['Create a screwdriver', 'object'],
  ['Create a wrench', 'object'],
  ['Create a pair of scissors', 'object'],
  ['Create a drill', 'object'],
  ['Create a laptop', 'object'],
  ['Create a camera', 'object'],
  ['Create a flashlight', 'object'],
  ['Create a padlock', 'object'],
];
const magicCases = [
  ['Create a wizard', 'wizard'],
  ['Create a wizard holding a book', 'book'],
  ['Create a witch holding a spellbook', 'book'],
  ['Create a sorcerer with a book', 'book'],
];
for (const [prompt, requiredAccessory] of magicCases) {
  const g=scratch.generate(prompt, []);
  assert.equal(g.arch, 'upright', prompt + ': magic character should use the upright body plan');
  assert.equal(g.unknown.length, 0, prompt + ': magical vocabulary must be recognized');
  assert.ok(g.parts.length >= 25, prompt + ': magical model should include a detailed body and accessories');
  if (requiredAccessory !== 'wizard') assert.ok(g.blueprint.acc.includes(requiredAccessory), prompt + ': expected magical accessory was not attached');
}
const layeredWearables = scratch.generate('Create a wizard wearing a hat and glasses and a backpack and a cape and a crown', []);
assert.equal(layeredWearables.unknown.length, 0, 'Every wearable item in a multi-accessory prompt must be recognized');
for (const item of ['hat', 'glasses', 'pack', 'cape', 'crown']) {
  assert.ok(layeredWearables.blueprint.acc.includes(item), 'Multi-accessory generation dropped ' + item);
}
assert.ok(layeredWearables.parts.length > 35, 'Multiple accessories must all contribute geometry in one generation');

const twentyAccessoryPrompt = 'Create a wizard wearing a hat and glasses and a crown and a helmet and a bow and a cape and a scarf and a backpack and a cap and goggles and a book and an umbrella and a flag and a flower and a balloon and a bone and a heart and a star and a guitar and a mug';
const twentyAccessories = scratch.generate(twentyAccessoryPrompt, []);
assert.equal(twentyAccessories.blueprint.acc.length, 20, 'The generator must retain all twenty requested accessories in one generation');
assert.equal(twentyAccessories.unknown.length, 0, 'All twenty accessory names must be recognized');
assert.ok(twentyAccessories.parts.length > 80, 'All twenty accessories must contribute geometry to the generated model');
assert.ok(!twentyAccessories.notes.some(n => /Could not build accessory/.test(n)), 'No accessory should fail during twenty-item generation');

const multiHeld = scratch.generate('Create a person holding a dragon and a cat', []);
assert.deepEqual(multiHeld.blueprint.subjects, ['person', 'dragon', 'cat'], 'One generation must retain every requested held subject');
assert.equal(multiHeld.blueprint.relation, 'holding', 'Multiple held subjects must retain their shared action');
assert.equal(multiHeld.blueprint.interactionScales.length, 3, 'The interaction scale array must retain an entry for the primary subject and both held subjects');
assert.equal(multiHeld.blueprint.interactionScales[0], 1, 'The primary subject must be recorded at its authored scale');
assert.ok(multiHeld.blueprint.interactionScales.every((scale) => Number.isFinite(scale) && scale > 0), 'Every held subject must have a valid recorded interaction scale');
assert.ok(multiHeld.parts.length > 45, 'Multiple held subjects must all contribute geometry');

const threeWayGroup = scratch.generate('Create a person beside a dragon and a cat', []);
assert.deepEqual(threeWayGroup.blueprint.subjects, ['person', 'dragon', 'cat'], 'Three-subject groups must retain every participant');
assert.equal(threeWayGroup.blueprint.relation, 'with', 'Three-subject groups must retain the combined-scene relation');
assert.ok(threeWayGroup.parts.length > 55, 'Every subject must contribute geometry to a three-subject scene');

const fourWayGroup = scratch.generate('Create a person beside a dragon and a giant spider and a robot', []);
assert.deepEqual(fourWayGroup.blueprint.subjects, ['person', 'dragon', 'spider', 'robot'], 'Four-subject groups must preserve all four requested participants');
assert.equal(fourWayGroup.blueprint.relation, 'with', 'Four-subject groups must preserve the combined-scene relation');
assert.ok(fourWayGroup.parts.length > 75, 'Four-subject groups must contain geometry from all participants');
assert.ok(fourWayGroup.unknown.length === 0, 'Four-subject group vocabulary must be recognized');

// Natural-language transition phrases should preserve the intended subjects,
 // actions, and accessories instead of becoming unknown vocabulary.
const bridgeWearables = scratch.generate('Create a dragon that is wearing a crown while carrying a flower and balloon', []);
assert.equal(bridgeWearables.unknown.length, 0, 'Relative clauses and accessory phrasing must not become unknown words');
for (const item of ['crown', 'flower', 'balloon']) assert.ok(bridgeWearables.blueprint.acc.includes(item), 'Bridge-word parsing dropped ' + item);
const besideScene = scratch.generate('Create a cat sitting next to a dog', []);
assert.deepEqual(besideScene.blueprint.subjects, ['cat', 'dog'], 'Next-to wording must preserve both scene subjects');
assert.equal(besideScene.blueprint.relation, 'with', 'Next-to wording must create a combined scene');
assert.equal(besideScene.unknown.length, 0, 'Pose and next-to transition words must not be treated as unknown nouns');
const multiBridgeGroup = scratch.generate('Create a person who is standing beside a dragon alongside a giant spider', []);
assert.deepEqual(multiBridgeGroup.blueprint.subjects, ['person', 'dragon', 'spider'], 'Beside and alongside phrases must retain all participants');
assert.equal(multiBridgeGroup.blueprint.relation, 'with', 'Beside wording must retain the combined-scene relation');
assert.equal(multiBridgeGroup.unknown.length, 0, 'Multi-clause placement phrasing must not produce unknown words');
const chewScene = scratch.generate('Create a snake chomping on an apple and a banana', []);
assert.deepEqual(chewScene.blueprint.subjects, ['snake', 'apple', 'banana'], 'Chomping-on wording must retain all food objects');
assert.equal(chewScene.blueprint.relation, 'eating', 'Chomping-on wording must map to the eating action');
assert.equal(chewScene.unknown.length, 0, 'Eating transition synonyms must be recognized');

const complexScene = scratch.generate('Create a flying dragon wearing a crown and cape while holding a flower and balloon', []);
assert.equal(complexScene.unknown.length, 0, 'A subject with movement and several different accessory types must be understood');
assert.ok(complexScene.blueprint.acc.includes('crown') && complexScene.blueprint.acc.includes('cape') && complexScene.blueprint.acc.includes('flower') && complexScene.blueprint.acc.includes('balloon'), 'The complex dragon must retain every requested accessory');
assert.ok(complexScene.parts.length > 45, 'The complex dragon must include body, wings and all accessories');

const multiFood = scratch.generate('Create a snake eating an apple and a banana', []);
assert.deepEqual(multiFood.blueprint.subjects, ['snake', 'apple', 'banana'], 'Multiple food objects must remain in an eating scene');
assert.equal(multiFood.blueprint.relation, 'eating', 'Multiple food objects must retain the eating action');
assert.equal(multiFood.blueprint.interactionScales.length, 3, 'Each food object must be positioned independently');
assert.ok(multiFood.parts.length > 35, 'The snake and both food objects must contribute geometry');



const flyingDragon = scratch.generate('Create a flying dragon', []);
assert.equal(flyingDragon.unknown.length, 0, 'Flying creature prompt must remain recognized');
assert.ok(flyingDragon.parts.filter(p => p[0] === 'w').length >= 4, 'Flying must activate visible wing geometry');
assert.ok(!flyingDragon.how.some(n => /Added a flat base/.test(n)), 'Flying creatures should not receive a ground platform');

const wizardWithBook = scratch.generate('Create a wizard holding a book', []);
const wizardMaxZ = Math.max(...wizardWithBook.parts.map(p => {
  if (p[0] === 'k') return Math.max(Math.abs(p[3]), Math.abs(p[6]));
  if (p[0] === 'w') return Math.max(Math.abs(p[3]), Math.abs(p[6]), Math.abs(p[9]));
  return Math.abs(p[3] || 0) + (p[6] || 0);
}));
assert.ok(wizardMaxZ > 10, 'Wizard arms and book must extend visibly beyond the torso instead of being embedded');
const outstretched = scratch.generate('Create a person with hands stretched out', []);
const normalPerson = scratch.generate('Create a person', []);
const maxPartZ = g => Math.max(...g.parts.map(p => {
  if (p[0] === 'k') return Math.max(Math.abs(p[3]), Math.abs(p[6]));
  if (p[0] === 'w') return Math.max(Math.abs(p[3]), Math.abs(p[6]), Math.abs(p[9]));
  return Math.abs(p[3] || 0) + (p[6] || 0);
}));
assert.ok(maxPartZ(outstretched) > maxPartZ(normalPerson) + 8, 'Outstretched-arm prompts must move both hands clearly away from the body');
const snakeEating = scratch.generate('Create a snake eating an apple', []);
assert.ok(!snakeEating.how.some(n => /Added a flat base/.test(n)), 'A snake eating food should not receive an automatic display platform');
assert.ok(!snakeEating.parts.some(p => p[0] === 'b'), 'A snake eating an apple should not contain a generated rectangular platform');
const flexiSnake = scratch.generate('Create an articulated flexi snake', []);
assert.equal(flexiSnake.arch, 'serpent', 'Articulated snake must retain its snake body plan');
assert.equal(flexiSnake.unknown.length, 0, 'Articulated and flexi modifiers must be recognized');
assert.equal(flexiSnake.blueprint.flags.articulated, true, 'Articulated modifier must activate flat-print mode');
assert.ok(!flexiSnake.parts.some(p => p[0] === 'b'), 'Flat articulated models must not receive a display platform');
function partBounds(p) {
  if (p[0] === 'k') { const r = Math.max(p[7], p[8]); return [Math.min(p[1], p[4]) - r, Math.min(p[2], p[5]) - r, Math.min(p[3], p[6]) - r, Math.max(p[1], p[4]) + r, Math.max(p[2], p[5]) + r, Math.max(p[3], p[6]) + r]; }
  if (p[0] === 'w') return [Math.min(p[1], p[4], p[7]), Math.min(p[2], p[5], p[8]), Math.min(p[3], p[6], p[9]), Math.max(p[1], p[4], p[7]), Math.max(p[2], p[5], p[8]), Math.max(p[3], p[6], p[9])];
  const [, x, y, z, a, b, d] = p;
  const e = p[0] === 's' ? [a, b, d] : p[0] === 'b' ? [a / 2, b / 2, d / 2] : [a, b / 2, a];
  return [x - e[0], y - e[1], z - e[2], x + e[0], y + e[1], z + e[2]];
}
const flexiBounds = flexiSnake.parts.reduce((acc, p) => {
  const b = partBounds(p);
  return [Math.min(acc[0], b[0]), Math.min(acc[1], b[1]), Math.min(acc[2], b[2]), Math.max(acc[3], b[3]), Math.max(acc[4], b[4]), Math.max(acc[5], b[5])];
}, [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
assert.ok(flexiBounds[4] - flexiBounds[1] >= 14 && flexiBounds[4] - flexiBounds[1] <= 16, 'Articulated models must be 10–20 mm high; default target is 15 mm');
assert.ok(flexiBounds[5] - flexiBounds[2] > 10, 'Flattening must preserve the recognizable 2D silhouette length');
assert.ok(flexiSnake.how.some(n => /15 mm vertical print height/.test(n)), 'The generated-model explanation must disclose the flat 15 mm profile');

const hardArticulatedCases = [
  'Create an articulated dragon with wings and a long curved tail',
  'Create a flexi dinosaur with a large head, tiny arms, and spikes',
  'Create an articulated crocodile with a long body and tail',
  'Create a print-in-place flexible snake wearing a crown',
  'Create an articulated turtle with a shell and four legs',
];
for (const prompt of hardArticulatedCases) {
  const g = scratch.generate(prompt, []);
  assert.equal(g.unknown.length, 0, prompt + ': every requested concept must be recognized');
  assert.equal(g.blueprint.flags.articulated, true, prompt + ': articulated wording must activate flat-print mode');
  assert.equal(g.blueprint.subjects.length, 1, prompt + ': a single articulated subject must not split into an unintended scene');
  assert.ok(!g.parts.some(p => p[0] === 'b'), prompt + ': articulated model must not receive a rectangular display platform');
  const bounds = g.parts.reduce((acc, p) => {
    const b = partBounds(p);
    return [Math.min(acc[0], b[0]), Math.min(acc[1], b[1]), Math.min(acc[2], b[2]), Math.max(acc[3], b[3]), Math.max(acc[4], b[4]), Math.max(acc[5], b[5])];
  }, [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
  const verticalHeight = bounds[4] - bounds[1];
  assert.ok(verticalHeight >= 14 && verticalHeight <= 16, prompt + ': vertical profile must stay near 15 mm (got ' + verticalHeight.toFixed(2) + ' mm)');
  assert.ok(bounds[3] - bounds[0] > 10 && bounds[5] - bounds[2] > 10, prompt + ': flattening must preserve a substantial 2D outline');
  assert.ok(g.how.some(n => /15 mm vertical print height/.test(n)), prompt + ': visitor-facing explanation must disclose the flat profile');
}



const wizardScar = scratch.generate('Create Harry Potter with his forehead scar', []);
assert.equal(wizardScar.unknown.length, 0, 'A requested scar must be treated as a feature, not an unknown object');
assert.equal(wizardScar.blueprint.features.scar, true, 'The prompt feature manifest must retain the forehead scar');
assert.ok(wizardScar.blueprint.builtFeatures.includes('forehead scar'), 'The model builder must add actual scar geometry');
const spiralWandDetails = scratch.generate('Create a wizard holding a wand with twisting spirals to the top and a place to grip it', []);
assert.equal(spiralWandDetails.unknown.length, 0, 'Wand spiral and grip wording must be recognized');
assert.ok(spiralWandDetails.blueprint.builtFeatures.includes('raised spiral wand detail'), 'A spiral wand must receive raised helical geometry');
assert.ok(spiralWandDetails.blueprint.builtFeatures.includes('textured wand grip'), 'A wand with a grip must receive grip geometry');
const forkTongueDragon = scratch.generate('Create a komodo dragon with four legs, a long tail, and a forked tongue', []);
assert.equal(forkTongueDragon.unknown.length, 0, 'Tongue anatomy must be recognized as a feature');
assert.equal(forkTongueDragon.blueprint.features.forkedTongue, true, 'Forked tongue must be retained in the feature manifest');
assert.ok(forkTongueDragon.blueprint.builtFeatures.includes('forked tongue'), 'The builder must add a forked tongue geometry');

// Stress-test character builds with defining anatomy, multiple accessories, and interactions.
const detailedHarry = scratch.generate('Create Harry Potter with his forehead scar, glasses, robe, and a wand with twisting spirals and a separate grip', []);
assert.equal(detailedHarry.unknown.length, 0, 'Harry Potter detailed character prompt must not drop recognized details');
assert.ok(detailedHarry.blueprint.builtFeatures.includes('forehead scar'), 'Harry Potter must include his requested scar geometry');
assert.ok(detailedHarry.blueprint.builtFeatures.includes('raised spiral wand detail'), 'Harry Potter wand must include the spiral');
assert.ok(detailedHarry.blueprint.builtFeatures.includes('textured wand grip'), 'Harry Potter wand must include a separate grip');
assert.ok(detailedHarry.blueprint.acc.includes('glasses') && detailedHarry.blueprint.acc.includes('wand'), 'Harry Potter glasses and wand must both be retained');
assert.ok(detailedHarry.parts.length > 45, 'Harry Potter detailed build is missing character/accessory geometry');

const detailedMario = scratch.generate('Create Mario wearing his cap and holding a book and a balloon', []);
assert.equal(detailedMario.unknown.length, 0, 'Mario multi-accessory prompt must be recognized');
assert.equal(detailedMario.blueprint.subjects[0], 'mario', 'Mario must remain the main character');
assert.ok(['hat', 'book', 'balloon'].every(k => detailedMario.blueprint.acc.includes(k)), 'Mario must retain cap, book, and balloon');
assert.ok(detailedMario.parts.length > 35, 'Mario must include body and all accessory geometry');

const detailedYoshi = scratch.generate('Create Yoshi with a long tail, four legs, and a visible tongue while eating an apple', []);
assert.equal(detailedYoshi.unknown.length, 0, 'Yoshi anatomy and eating prompt must be recognized');
assert.equal(detailedYoshi.blueprint.subjects[0], 'yoshi', 'Yoshi must remain the main character');
assert.equal(detailedYoshi.blueprint.relation, 'eating', 'Yoshi must be positioned eating the apple');
assert.equal(detailedYoshi.blueprint.features.tongue, true, 'Yoshi tongue request must survive prompt parsing');
assert.ok(detailedYoshi.blueprint.builtFeatures.includes('visible tongue'), 'Yoshi must receive visible tongue geometry');
assert.ok(detailedYoshi.parts.length > 35, 'Yoshi and apple scene must include both subjects and anatomy');

const detailedFight = scratch.generate('Create Donkey Kong fighting Mario, with Donkey Kong having long powerful arms and Mario wearing a cap', []);
assert.equal(detailedFight.unknown.length, 0, 'Multi-character fight prompt must not discard either character');
assert.equal(detailedFight.blueprint.relation, 'fighting', 'Fight action must be retained');
assert.deepEqual(detailedFight.blueprint.subjects, ['donkeykong', 'mario'], 'Both named characters must be built in the requested order');
assert.ok(detailedFight.parts.length > 55, 'Fight scene must contain both complete character builds');

const detailedDragon = scratch.generate('Create a flying dragon with two large wings, four legs, a long tail, horns, a forked tongue, a crown, and a cape', []);
assert.equal(detailedDragon.unknown.length, 0, 'Dragon anatomy and accessory prompt must be recognized');
assert.equal(detailedDragon.blueprint.features.forkedTongue, true, 'Dragon forked tongue request must be retained');
assert.ok(detailedDragon.blueprint.builtFeatures.includes('forked tongue'), 'Dragon must include forked tongue geometry');
assert.ok(detailedDragon.blueprint.acc.includes('crown') && detailedDragon.blueprint.acc.includes('cape'), 'Dragon must retain crown and cape');
assert.ok(detailedDragon.parts.length > 55, 'Dragon must include its body, limbs, wings, tail, tongue, and accessories');

const detailedAnimalChecks = [
  ['Create a panda', 'bear'],
  ['Create a zebra', 'horse'],
  ['Create a tortoise', 'turtle'],
  ['Create a dragon', 'dragon'],
  ['Create a crocodile', 'crocodile'],
  ['Create a cow', 'cow'],
  ['Create a camel', 'camel'],
  ['Create a triceratops', 'triceratops'],
  ['Create a penguin', 'penguin'],
  ['Create an owl', 'owl'],
  ['Create a peacock', 'peacock'],
  ['Create a shark', 'shark'],
  ['Create a stingray', 'stingray'],
  ['Create an octopus', 'octopus'],
  ['Create a jellyfish', 'jellyfish'],
  ['Create a seahorse', 'seahorse'],
  ['Create a platypus', 'platypus'],
  ['Create a sloth', 'sloth'],
  ['Create a raccoon', 'raccoon'],
  ['Create an otter', 'otter'],
  ['Create a beaver', 'beaver'],
];
const speciesAliasChecks = [
  ['Create a kitten', 'cat'], ['Create a housecat', 'cat'], ['Create an arctic fox', 'fox'],
  ['Create a timber wolf', 'wolf'], ['Create a lioness', 'lion'], ['Create a puma', 'lion'],
  ['Create a piglet', 'pig'], ['Create a calf', 'cow'], ['Create a heifer', 'cow'],
  ['Create a lamb', 'sheep'], ['Create a kid goat', 'goat'], ['Create a dromedary', 'camel'],
  ['Create a gharial', 'crocodile'], ['Create a colt', 'horse'], ['Create a filly', 'horse'],
  ['Create a fawn', 'deer'], ['Create a cub', 'bear'], ['Create a tortoise', 'turtle']
];
for (const [prompt, species] of speciesAliasChecks) {
  const understood = scratch.understand(prompt, []);
  assert.equal(understood.bp.unknown.length, 0, prompt + ': alias should be recognized');
  assert.equal(understood.bp.subject.species, species, prompt + ': alias should select dedicated species anatomy');
  const model = scratch.generate(prompt, []);
  assert.ok(model.parts.length >= 18, prompt + ': alias should generate detailed anatomy');
}
for (const [prompt, species] of detailedAnimalChecks) {
  const g=scratch.generate(prompt, []);
  assert.equal(g.unknown.length,0,prompt+': animal must be recognized');
  assert.equal(g.blueprint.subjects.length,1,prompt+': animal must remain a single subject');
  assert.equal(scratch.understand(prompt, []).bp.subject.species, species, prompt+': expected species-specific builder was not selected');
  assert.ok(g.parts.length>=18,prompt+': animal detail geometry is missing (parts=' + g.parts.length + ')');
}
const detailedCrab = scratch.generate('Create a crab with eight legs and two claws', []);
assert.equal(detailedCrab.unknown.length, 0, 'Crab anatomy prompt must be fully recognized');
assert.ok(detailedCrab.parts.filter(p => p[0] === 'k').length >= 30, 'Crab must have articulated leg joints, eye stalks, and defined pincers');
assert.ok(detailedCrab.parts.length > 70, 'Crab must include its carapace, shell rim, segmented underside, and claws');
const detailedOpah = scratch.generate('Create an opah', []);
assert.equal(detailedOpah.unknown.length, 0, 'Opah prompt must be fully recognized');
assert.ok(detailedOpah.parts.filter(p => p[0] === 'w').length >= 7, 'Opah must include broad pectoral and distinct dorsal/anal fins');
assert.ok(detailedOpah.parts.length > 65, 'Opah must include gill plates, fin rays, eye rims, and body detailing');
const detailedOwl = scratch.generate('Create an owl', []);
assert.ok(detailedOwl.parts.length > 65, 'Owl must include layered facial disks, eye rings, chest feathers, and talons');
const detailedPeacock = scratch.generate('Create a peacock', []);
assert.ok(detailedPeacock.parts.length > 70, 'Peacock must include a layered fan with raised eye-spots on its tail feathers');
const boundsForModel = g => g.parts.reduce((acc,p) => {
  const b=partBounds(p);
  return [Math.min(acc[0],b[0]),Math.min(acc[1],b[1]),Math.min(acc[2],b[2]),Math.max(acc[3],b[3]),Math.max(acc[4],b[4]),Math.max(acc[5],b[5])];
},[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]);

// Explicit animal-back accessory placement and surface emblems must become real geometry.
const plainDog = scratch.generate('Create a dog', []);
const superDog = scratch.generate('Generate a dog with a cape on his back with a lightning bolt on the cape', []);
assert.equal(superDog.arch, 'quad', 'A caped dog must retain the quadruped body plan');
assert.deepEqual(superDog.blueprint.subjects, ['dog'], 'The cape marking must not become an extra scene subject');
assert.deepEqual(superDog.blueprint.acc, ['cape'], 'Mentioning the cape surface must not create a second cape');
assert.equal(superDog.unknown.length, 0, 'Cape placement and lightning-bolt wording must be fully understood');
assert.equal(superDog.blueprint.features.capeOnBack, true, 'The explicit on-his-back instruction must be retained');
assert.equal(superDog.blueprint.features.lightningBolt, true, 'The lightning-bolt emblem must be retained as a feature');
assert.ok(superDog.blueprint.builtFeatures.includes('cape anchored across the upper back behind the shoulders, clear of the tail'), 'Cape placement must be recorded as an upper-back attachment');
assert.ok(superDog.blueprint.builtFeatures.includes('raised lightning bolt emblem attached to the cape surface'), 'The lightning bolt must be recorded as cape geometry');
const basePrimitiveCounts = new Map();
for (const part of plainDog.parts) {
  const key = JSON.stringify(part);
  basePrimitiveCounts.set(key, (basePrimitiveCounts.get(key) || 0) + 1);
}
const dogCapeParts = superDog.parts.filter((part) => {
  const key = JSON.stringify(part), count = basePrimitiveCounts.get(key) || 0;
  if (count > 0) { basePrimitiveCounts.set(key, count - 1); return false; }
  return true;
});
assert.ok(dogCapeParts.filter(p => p[0] === 'w').length >= 6, 'A quadruped cape must include a dorsal panel and both draped side panels');
assert.ok(dogCapeParts.filter(p => p[0] === 'k').length >= 10, 'The lightning bolt must add raised geometry on both cape sides');
const dogCapeBounds = boundsForModel({ parts: dogCapeParts });
assert.ok(dogCapeBounds[0] > -25, 'The cape must stop before the dog tail instead of being attached at the tail tip');
assert.ok(dogCapeBounds[3] > 4, 'The cape must reach the shoulder/back attachment area');
const dogCapeMesh = buildMesh({ parts: superDog.parts, cuts: superDog.cuts, shape: 'scratch', tier: 'low', profile: superDog.blueprint });
assert.ok(dogCapeMesh.length > 0, 'The dog cape and lightning bolt must generate a printable mesh');
assert.equal(meshComponentSizes(dogCapeMesh).length, 1, 'The cape, emblem, and dog must form one connected printable mesh');
fs.writeFileSync('/tmp/modelcreator-dog-cape-lightning.png', render.renderPng(dogCapeMesh, { color: '#2f6bff', yaw: 0.7, pitch: 0.32, size: 520, stage: true }));

const dogPack = scratch.generate('Create a dog wearing a backpack on its back', []);
assert.equal(dogPack.unknown.length, 0, 'A dog wearing a backpack must be fully understood');
assert.ok(dogPack.blueprint.acc.includes('pack'), 'The backpack must remain an attached accessory');
const dogPackBaseCounts = new Map();
for (const part of plainDog.parts) {
  const key = JSON.stringify(part);
  dogPackBaseCounts.set(key, (dogPackBaseCounts.get(key) || 0) + 1);
}
const dogPackParts = dogPack.parts.filter((part) => {
  const key = JSON.stringify(part), count = dogPackBaseCounts.get(key) || 0;
  if (count > 0) { dogPackBaseCounts.set(key, count - 1); return false; }
  return true;
});
const dogPackBounds = boundsForModel({ parts: dogPackParts });

assert.ok(dogPackBounds[1] >= 30, "The backpack must sit on the dog's upper back rather than near the tail or underneath the body");
assert.ok(dogPackBounds[0] > -26, 'The backpack must not be placed at the tail tip');
const dogPackMesh = buildMesh({ parts: dogPack.parts, cuts: dogPack.cuts, shape: 'scratch', tier: 'low', profile: dogPack.blueprint });
assert.ok(dogPackMesh.length > 0, 'The dog backpack must generate a printable mesh');
assert.equal(meshComponentSizes(dogPackMesh).length, 1, 'The backpack and dog must form one connected printable mesh');

const crabBounds=boundsForModel(detailedCrab);
assert.ok(crabBounds[5]-crabBounds[2] > (crabBounds[3]-crabBounds[0])*.8, 'Crab silhouette must be broad across its shell, not a long generic insect body');
assert.ok(!detailedCrab.parts.some(p=>p[0]==='b'), 'Crab should stand on its legs without a display pedestal');
assert.ok(!detailedCrab.how.some(n=>/Added a flat base/.test(n)), 'Crab should not be given a display base when its eight legs can support it');
assert.ok(!detailedCrab.parts.some(p=>p[0]==='c' && p[5] <= 3), 'Crab mesh must not contain the short cylindrical display pedestal');
const opahBounds=boundsForModel(detailedOpah);
assert.ok(opahBounds[4]-opahBounds[1] > (opahBounds[3]-opahBounds[0])*.55, 'Opah must have a deep, rounded moonfish silhouette rather than a narrow shark profile');
const peacockBounds=boundsForModel(detailedPeacock);
assert.ok(peacockBounds[4]-peacockBounds[1] > (peacockBounds[3]-peacockBounds[0])*.48, 'Peacock tail fan must spread visibly in the side-view silhouette');
for (const [prompt, expectedArch] of expandedCases) {
  const g = scratch.generate(prompt, []);
  assert.equal(g.arch, expectedArch, prompt + ': wrong catalogue body plan');
  assert.equal(g.unknown.length, 0, prompt + ': catalogue term was not recognized');
  assert.ok(g.parts.length > 1, prompt + ': catalogue term produced no meaningful model geometry');
}

for (const item of cases) {
  const slug = (item.relation ? item.relation + '-' : '') + item.subject;
  const g = scratch.generate(item.prompt, []);
  assert.equal(g.arch, item.arch, item.prompt + ': wrong body plan');
  assert.equal(g.subject, item.subject, item.prompt + ': wrong subject');
  assert.ok(g.parts.length >= 1, item.prompt + ': generated no geometry');
  if (item.species) assert.equal(scratch.understand(item.prompt, []).bp.subject.species, item.species, item.prompt + ': species-specific anatomy was not selected');
  if (item.subject === 'blorpt') {
    assert.equal(g.parts.length, 1, 'An unknown subject should be a single neutral placeholder, not invented human anatomy');
    assert.equal(g.parts[0][0], 's', 'Unknown subject placeholder should be a neutral rounded solid');
    assert.ok(g.notes.some(n => /neutral placeholder/.test(n)), 'Unknown subject should be clearly identified as a placeholder');
  }
  if (item.relation) {
    assert.equal(g.unknown.length, 0, item.prompt + ': both subjects must be recognized');
    assert.equal(g.blueprint.relation, item.relation, item.prompt + ': the action word must create a relationship');
    assert.deepEqual(g.blueprint.subjects, item.subjects, item.prompt + ': both subjects must enter the geometry builder in scene order');
    const minSceneParts = item.relation === 'eating' ? 20 : item.relation === 'fighting' ? 30 : 40;
    assert.ok(g.parts.length >= minSceneParts, item.prompt + ': the scene must contain geometry for both subjects');
    if (item.relation === 'holding') {
      assert.ok(g.how.some(n => /placed in the figure’s hand/.test(n)), 'The explanation must confirm the held subject was placed in the figure’s hand');
      assert.ok(g.blueprint.interactionScales[1] >= .45, 'Held objects must be large enough to read as a separate model');
    }
    if (item.relation === 'eating') assert.ok(g.how.some(n => /positioned at the mouth/.test(n)), 'Food must be positioned at the character’s mouth');
    if (item.relation === 'fighting') assert.ok(g.how.some(n => /facing each other/.test(n)), 'Fighting subjects must be arranged facing one another');
    if (item.relation === 'riding') {
      assert.ok(g.how.some(n => /riding on horse/.test(n)), 'The rider must be placed on the mount');
      assert.ok(g.blueprint.interactionScales[1] >= .65, 'The rider must remain large enough to be visibly recognizable above the mount');
    }
  }
  if (item.subject === 'dragon') {
    assert.equal(g.unknown.length, 0, 'Dragon must be recognized, not sent to the generic placeholder');
    assert.ok(g.parts.length >= 20, 'Dragon should contain its body, neck, head, legs, wings and tail—not a single rounded primitive');
    assert.ok(g.parts.filter(p => p[0] === 'w').length >= 4, 'Dragon should include visible wing-membrane geometry on both sides');
    assert.ok(g.parts.some(p => p[0] === 'k' && p[8] < p[7]), 'Dragon should include tapered anatomy such as horns, limbs and tail sections');
  }
  if (item.subject === 'castle') {
    const coneCount = g.parts.filter(p => p[0] === 'n').length;
    assert.equal(coneCount, 4, 'A plain castle should have its four corner caps and no extra central spire');
  }
  const mesh = buildMesh({ parts: g.parts, cuts: g.cuts, shape: 'scratch', tier: 'low', profile: g.blueprint });
  assert.ok(mesh.length > 0, item.prompt + ': generated an empty mesh');
  const components = meshComponentSizes(mesh);
  fs.writeFileSync('/tmp/modelcreator-' + slug + '.png', render.renderPng(mesh, { color: '#2f6bff', yaw: -Math.PI / 2 + 0.55, pitch: 0.3, size: 420, stage: true }));
  assert.equal(components.length, 1, item.prompt + ': low-detail mesh contains detached geometry (' + components.join(', ') + ' triangles)');

  // Exercise the same estimation, size-normalization, and medium-detail build
  // used by server.js for the customer's production 3D preview.
  const spec = { shape: 'scratch', prompt: item.prompt, size_mm: 80, detail: 'high', material: 'PLA' };
  const estimate = core.estimate(spec);
  const base = core.partsFor({ shape: 'scratch', prompt: item.prompt }).parts[0];
  const scale = estimate.parts[0][4] / base[4];
  const off = [
    estimate.parts[0][1] - scale * base[1],
    estimate.parts[0][2] - scale * base[2],
    estimate.parts[0][3] - scale * base[3],
  ];
  assert.ok(estimate.generator_profile && Array.isArray(estimate.generator_profile.subjectProfiles), item.prompt + ': estimate must carry the generated subject profile into the mesher');
  const productionMesh = buildMesh({ parts: estimate.parts, cuts: estimate.cuts, shape: 'scratch', s: scale, off, tier: 'medium', profile: estimate.generator_profile });
  assert.ok(productionMesh.length > 0, item.prompt + ': production preview returned an empty mesh');
  const productionComponents = meshComponentSizes(productionMesh);
  fs.writeFileSync('/tmp/modelcreator-production-' + slug + '.png', render.renderPng(productionMesh, { color: '#2f6bff', yaw: 0.7, pitch: 0.32, size: 520, stage: true }));
  assert.equal(productionComponents.length, 1, item.prompt + ': production preview contains detached geometry (' + productionComponents.join(', ') + ' triangles)');
  console.log(item.prompt + ': ' + g.parts.length + ' primitives; production mesh ' + productionMesh.length / 9 + ' triangles; one connected component');
}
// Surface-profile regression: category metadata should add a subtle, connected fur finish
// rather than producing the same featureless surface as an unprofiled primitive.
const surfaceProbeParts = [['s', 0, 16, 0, 14, 16, 12]];
const plainSurface = buildMesh({ parts: surfaceProbeParts, shape: 'scratch', tier: 'medium' });
const furSurface = buildMesh({
  parts: surfaceProbeParts,
  shape: 'scratch',
  tier: 'medium',
  profile: { arch: 'quad', subjectProfiles: [{ arch: 'quad', species: 'cat', word: 'cat' }] }
});
assert.ok(plainSurface.length > 0 && furSurface.length > 0, 'Surface-detail probe should produce both meshes');
assert.notEqual(
  Buffer.compare(Buffer.from(plainSurface.buffer), Buffer.from(furSurface.buffer)),
  0,
  'A category profile should change the generated surface geometry'
);
assert.equal(meshComponentSizes(furSurface).length, 1, 'Surface texturing must keep the model as one connected printable mesh');

// Compound names should resolve to one object; adjacent known nouns should form a scene.
const yoshiEgg = scratch.understand('Create a Yoshi egg').bp;
assert.equal(yoshiEgg.subject.word, 'egg', 'Yoshi egg should resolve to the egg object, not a Yoshi figure');
assert.equal(yoshiEgg.subjects.length, 1, 'Yoshi egg is one compound object');
const wizardDragon = scratch.understand('Create a wizard dragon').bp;
assert.equal(wizardDragon.subjects.length, 2, 'Adjacent recognized subjects should both be retained');
assert.equal(wizardDragon.relation, 'with', 'Adjacent subjects should default to a combined scene');
const designSafety = require('../lib/design-safety');
assert.equal(designSafety.isRestrictedPrompt('Create a bolt'), true, 'An ambiguous bolt request must not enter the 3D generator');
assert.equal(designSafety.isRestrictedPrompt('Create a threaded metal bolt fastener with a nut'), false, 'A clearly described everyday fastener is allowed');
scratch.LEX.set('bolt', { arch: 'object', preset: { kind: 'bolt' }, name: 'bolt', word: 'bolt' });
const bolt = scratch.generate('Create a threaded metal bolt fastener with a nut', []);
assert.equal(bolt.arch, 'object');
assert.equal(bolt.subject, 'bolt');
assert.ok(bolt.parts.length >= 8, 'The fastener design should contain a head, shaft, and thread detail');
const boltMesh = buildMesh({ parts: bolt.parts, cuts: bolt.cuts, shape: 'scratch', tier: 'low' });
assert.ok(boltMesh.length > 0, 'The bolt fastener preview should create a mesh');
assert.equal(meshComponentSizes(boltMesh).length, 1, 'The bolt fastener should be one connected printable part');
scratch.LEX.delete('bolt');
console.log('Model Creator, bolt fastener, unknown-subject, AI model attachment, and production preview regression tests passed.');
