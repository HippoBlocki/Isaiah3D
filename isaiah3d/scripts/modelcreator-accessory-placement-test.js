'use strict';
const assert = require('node:assert/strict');
const scratch = require('../lib/scratch');
const { buildMesh } = require('../lib/sdf');

function partBounds(p) {
  if (p[0] === 'k') {
    const r = Math.max(p[7], p[8]);
    return [Math.min(p[1], p[4]) - r, Math.min(p[2], p[5]) - r, Math.min(p[3], p[6]) - r,
      Math.max(p[1], p[4]) + r, Math.max(p[2], p[5]) + r, Math.max(p[3], p[6]) + r];
  }
  if (p[0] === 'w') {
    return [Math.min(p[1], p[4], p[7]), Math.min(p[2], p[5], p[8]), Math.min(p[3], p[6], p[9]),
      Math.max(p[1], p[4], p[7]), Math.max(p[2], p[5], p[8]), Math.max(p[3], p[6], p[9])];
  }
  const [, x, y, z, a, b, d] = p;
  const e = p[0] === 's' ? [a, b, d] : p[0] === 'b' ? [a / 2, b / 2, d / 2] : [a, b / 2, a];
  return [x - e[0], y - e[1], z - e[2], x + e[0], y + e[1], z + e[2]];
}
function bounds(parts) {
  return parts.reduce((out, part) => {
    const b = partBounds(part);
    return [Math.min(out[0], b[0]), Math.min(out[1], b[1]), Math.min(out[2], b[2]),
      Math.max(out[3], b[3]), Math.max(out[4], b[4]), Math.max(out[5], b[5])];
  }, [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
}
function addedParts(base, generated) {
  const counts = new Map();
  for (const part of base) {
    const key = JSON.stringify(part);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return generated.filter((part) => {
    const key = JSON.stringify(part), count = counts.get(key) || 0;
    if (count > 0) { counts.set(key, count - 1); return false; }
    return true;
  });
}
function meshComponentCount(F) {
  const ids = new Map(), parent = [], roots = [];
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
    join(a, b); join(a, c); roots.push(a);
  }
  return new Set(roots.map(find)).size;
}
function assertOnePrintableMesh(model, label) {
  const mesh = buildMesh({
    parts: model.parts,
    cuts: model.cuts,
    shape: 'scratch',
    tier: 'low',
    profile: model.blueprint,
  });
  assert.ok(mesh.length > 0, label + ' should create a non-empty mesh');
  assert.equal(meshComponentCount(mesh), 1, label + ' must fuse into one connected printable mesh');
}

const plainDog = scratch.generate('Create a dog', []);
const capedDog = scratch.generate('Generate a dog with a cape on his back with a lightning bolt on the cape', []);
assert.equal(capedDog.arch, 'quad', 'Dog must keep its quadruped body plan');
assert.deepEqual(capedDog.blueprint.subjects, ['dog'], 'Cape details must not become extra subjects');
assert.deepEqual(capedDog.blueprint.acc, ['cape'], 'The cape surface phrase must not create a duplicate cape');
assert.equal(capedDog.unknown.length, 0, 'Cape placement and lightning-bolt wording must be understood');
assert.equal(capedDog.blueprint.features.capeOnBack, true, 'Explicit upper-back placement must be retained');
assert.equal(capedDog.blueprint.features.lightningBolt, true, 'The lightning-bolt detail must be retained');
const capeParts = addedParts(plainDog.parts, capedDog.parts);
assert.ok(capeParts.filter(p => p[0] === 'w').length >= 6, 'Cape must have a dorsal panel and draped panels on both sides');
assert.ok(capeParts.filter(p => p[0] === 'k').length >= 10, 'The bolt must add raised geometry on both cape sides');
const capeBounds = bounds(capeParts);
assert.ok(capeBounds[0] > -25, 'Cape must stop before the tail');
assert.ok(capeBounds[3] > 4, 'Cape must reach the shoulder/back region');
assertOnePrintableMesh(capedDog, 'Dog with cape and lightning bolt');

const backpackDog = scratch.generate('Create a dog wearing a backpack on its back', []);
assert.equal(backpackDog.unknown.length, 0, 'Backpack wording must be understood');
assert.ok(backpackDog.blueprint.acc.includes('pack'), 'Backpack must be retained as an accessory');
const packParts = addedParts(plainDog.parts, backpackDog.parts);
assert.ok(packParts.some(p => p[0] === 'b'), 'Backpack must add actual solid geometry');
const packBounds = bounds(packParts);
assert.ok(packBounds[1] >= 30, 'Backpack must sit on the upper back, not underneath the body');
assert.ok(packBounds[0] > -26, 'Backpack must stay clear of the tail tip');
assertOnePrintableMesh(backpackDog, 'Dog with backpack');

const sideShield = scratch.generate('Create a dog with a shield on its side', []);
assert.equal(sideShield.unknown.length, 0, 'Side placement wording must be understood');
assert.deepEqual(sideShield.blueprint.acc, ['shield'], 'Side shield must remain one shield accessory');
assert.deepEqual(sideShield.blueprint.accPositions, ['side'], 'Shield must use the side anchor');
assertOnePrintableMesh(sideShield, 'Dog with side-mounted shield');

const chestBadge = scratch.generate('Create a dog with a shield on its chest', []);
assert.equal(chestBadge.unknown.length, 0, 'Chest placement wording must not create unknown tokens');
assert.deepEqual(chestBadge.blueprint.accPositions, ['front'], 'Chest/front placement must resolve to the front anchor');

const legShield = scratch.generate('Create a dog with a shield on its leg', []);
assert.deepEqual(legShield.blueprint.accPositions, ['leg'], 'Leg placement must resolve to a leg anchor');
assertOnePrintableMesh(legShield, 'Dog with leg-mounted shield');

const leftHandFlower = scratch.generate('Create a person holding a flower in his left hand', []);
assert.equal(leftHandFlower.unknown.length, 0, 'Left-hand decorative placement wording must be understood');
assert.deepEqual(leftHandFlower.blueprint.acc, ['flower'], 'Left-hand placement must retain the flower accessory');
assert.equal(leftHandFlower.blueprint.accPlacements[0].handSide, 'left', 'Flower must retain explicit left-hand intent');
assert.equal(leftHandFlower.blueprint.accPlacements[0].at, 'hand2', 'Left-hand flower must use the second hand anchor');
assertOnePrintableMesh(leftHandFlower, 'Person holding a flower in the left hand');

const rightHandBalloon = scratch.generate('Create a person holding a balloon in his right hand', []);
assert.equal(rightHandBalloon.unknown.length, 0, 'Right-hand decorative placement wording must be understood');
assert.deepEqual(rightHandBalloon.blueprint.acc, ['balloon'], 'Right-hand placement must retain the balloon accessory');
assert.equal(rightHandBalloon.blueprint.accPlacements[0].handSide, 'right', 'Balloon must retain explicit right-hand intent');
assert.equal(rightHandBalloon.blueprint.accPlacements[0].at, 'hand', 'Right-hand balloon must use the primary hand anchor');
assertOnePrintableMesh(rightHandBalloon, 'Person holding a balloon in the right hand');

const badgeOverCape = scratch.generate('Create a dog wearing a cape with a badge over the cape', []);
assert.equal(badgeOverCape.unknown.length, 0, 'Layered accessory wording must be understood');
assert.deepEqual(badgeOverCape.blueprint.acc, ['cape', 'badge'], 'Cape and badge must remain separate accessories');
assert.equal(badgeOverCape.blueprint.accPlacements[1].layerOver, 'cape', 'Badge must be attached as a layer over the cape');
assert.equal(badgeOverCape.blueprint.accPlacements[1].position, 'back', 'Badge over cape must use the cape back surface');
assert.ok(addedParts(plainDog.parts, badgeOverCape.parts).some(p => p[0] === 'c'), 'Badge must add raised solid geometry');

console.log('Accessory placement regression passed: upper-back cape, two-sided lightning emblem, backpack, and connected printable meshes.');
