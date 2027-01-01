'use strict';

const assert = require('node:assert/strict');
const scratch = require('../lib/scratch');

function parse(prompt) {
  return scratch.understand(prompt).bp;
}
function check(prompt, expected) {
  const bp = parse(prompt);
  for (const [key, value] of Object.entries(expected)) {
    const actual = key === 'subjects'
      ? bp.subjects.map((subject) => subject.word || subject.name)
      : bp[key];
    assert.deepEqual(actual, value, prompt + ' -> ' + key);
  }
  assert.ok(bp.subjects.length >= 1, prompt + ' should retain its main subject');
  return bp;
}

// Different everyday phrasings should resolve to the same scene relationships.
check('Create a wizard carrying a wand', { relation: 'holding' });
check('Create a person who is holding a small dragon', { relation: 'holding' });
check('Create Yoshi munching on an apple', { relation: 'eating' });
check('Create Yoshi ate an apple', { relation: 'eating' });
check('Create a dragon that fought a robot', { relation: 'fighting' });
check('Create a child riding on a horse', { relation: 'riding', subjects: ['horse', 'child'] });
check('Create a fox chasing a rabbit', { relation: 'chasing', subjects: ['fox', 'rabbit'] });
check('Create a dog looking at a cat', { relation: 'facing', subjects: ['dog', 'cat'] });
check('Create a star perched on a tree', { relation: 'on', subjects: ['tree', 'star'] });
check('Create a turtle beneath a tree', { relation: 'under', subjects: ['tree', 'turtle'] });
check('Create a cat next to a mushroom', { relation: 'with', subjects: ['cat', 'mushroom'] });

// Counts, parts, modifiers and negative instructions must survive parsing.
const multiPart = check('Create a three-headed dragon with six legs and two wings', {});
assert.equal(multiPart.t.heads, 3);
assert.equal(multiPart.t.legs, 6);
assert.equal(multiPart.t.wings, 2);

const castle = check('Create a very tall castle with two towers', {});
assert.equal(castle.arch, 'building');
assert.equal(castle.t.towers, 2);
assert.ok(castle.p.hgt > 1, 'tall should change the proportions');

const animal = check('Create a tiny dog with floppy ears and a curled tail', {});
assert.equal(animal.arch, 'quad');
assert.equal(animal.t.ears, 'floppy');
assert.equal(animal.t.tail, 'curl');
assert.equal(animal.size, 'small');

const missingPart = check('Create a turtle without a tail', {});
assert.equal(missingPart.t.tail, 'none');

const accessories = check('Create an owl wearing goggles and a cape', {});
assert.ok(accessories.acc.some((item) => item.kind === 'glasses' || item.name === 'goggles'));
assert.ok(accessories.acc.some((item) => item.kind === 'cape' || item.name === 'cape'));

const unknown = parse('Create a blorpt');
assert.ok(unknown.unknown.includes('blorpt'), 'Unknown concepts should be reported, not silently guessed');

// Test generated scene plans as well as parser labels.
const onTop = scratch.generate('Create a star on top of a tree');
assert.equal(onTop.blueprint.relation, 'on');
assert.deepEqual(onTop.blueprint.subjects, ['tree', 'star']);
assert.ok(onTop.blueprint.interactionScales[1] > 0 && onTop.blueprint.interactionScales[1] <= 1);
assert.ok(onTop.how.some((line) => /placed on top of/i.test(line)));

const chasing = scratch.generate('Create a fox chasing a rabbit');
assert.equal(chasing.blueprint.relation, 'chasing');
assert.deepEqual(chasing.blueprint.subjects, ['fox', 'rabbit']);
assert.ok(chasing.how.some((line) => /chasing/i.test(line)));

const munching = scratch.generate('Create Yoshi munching on an apple');
assert.equal(munching.blueprint.relation, 'eating', 'The eating action must take precedence over the word on');
assert.deepEqual(munching.blueprint.subjects, ['yoshi', 'apple']);
assert.equal(munching.unknown.length, 0);

const eating = scratch.generate('Create Yoshi munched an apple');
assert.equal(eating.blueprint.relation, 'eating');
assert.deepEqual(eating.blueprint.subjects, ['yoshi', 'apple']);
assert.equal(eating.unknown.length, 0);



// Accessory phrasing should keep the main figure and attach the item instead of
// incorrectly treating a held object as a second full-size scene subject.
for (const prompt of [
  'Create a wizard who is holding a wand',
  'Create a wizard carrying a wand in its arms',
  'Create a dog that clutches a bone'
]) {
  const bp = parse(prompt);
  assert.equal(bp.relation, 'holding', prompt + ' should resolve holding');
  assert.equal(bp.subjects.length, 1, prompt + ' should keep the held item as an accessory');
  assert.ok(bp.acc.length >= 1, prompt + ' should retain the accessory');
}
check('Create Yoshi is eating an apple', { relation: 'eating', subjects: ['yoshi', 'apple'] });
check('Create a Yoshi that is munching on an apple', { relation: 'eating', subjects: ['yoshi', 'apple'] });

// More conversational verb forms and paraphrases should preserve the same scene plan.
for (const prompt of [
  'Create a dragon that is battling a robot',
  'Create a dragon that fights with a robot',
  'Create a fox running after a rabbit',
  'Create a fox that ran after a rabbit',
  'Create a dog looking toward a cat',
  'Create a child sitting astride a horse'
]) {
  const bp = parse(prompt);
  assert.ok(bp.subjects.length >= 2, prompt + ' should preserve both scene subjects');
  assert.ok(['holding', 'eating', 'fighting', 'chasing', 'facing', 'riding'].includes(bp.relation), prompt + ' should resolve a supported relation');
}
check('Create a fox running after a rabbit', { relation: 'chasing', subjects: ['fox', 'rabbit'] });
check('Create a dragon that fights with a robot', { relation: 'fighting', subjects: ['dragon', 'robot'] });
check('Create a dog looking toward a cat', { relation: 'facing', subjects: ['dog', 'cat'] });
check('Create a child sitting astride a horse', { relation: 'riding', subjects: ['horse', 'child'] });


// Complicated prompts must preserve the main action while retaining every
// additional subject, count, accessory, and recognized descriptive word.
const detailedDragon = check(
  'Create a tiny purple dragon with three heads, four wings, six legs, a curled tail, and a wizard hat',
  { relation: '', subjects: ['dragon'] }
);
assert.equal(detailedDragon.t.heads, 3);
assert.equal(detailedDragon.t.wings, 4);
assert.equal(detailedDragon.t.legs, 6);
assert.equal(detailedDragon.t.tail, 'curl');
assert.ok(detailedDragon.acc.some((item) => item.kind === 'hat'));

const layeredScene = check(
  'Make a friendly robot holding a small dragon while standing beside a tall castle with two towers',
  { relation: 'holding', subjects: ['robot', 'dragon', 'castle'] }
);
assert.equal(layeredScene.unknown.length, 0);
assert.equal(layeredScene.t.towers, 2);

const multiAction = check(
  'Create a dog looking toward a cat while holding a bone',
  { relation: 'facing', subjects: ['dog', 'cat'] }
);
assert.ok(multiAction.acc.some((item) => item.kind === 'bone'));
assert.equal(multiAction.unknown.length, 0);

const riderScene = check(
  'Create a child sitting astride a horse with a saddle, while a dog runs beside them',
  { relation: 'riding', subjects: ['child', 'horse', 'dog'] }
);
assert.ok(riderScene.acc.some((item) => item.kind === 'saddle'));
assert.equal(riderScene.unknown.length, 0);

const chasingScene = check(
  'Create a fox running after a rabbit beneath a tree, with a mushroom next to the tree',
  { relation: 'chasing', subjects: ['fox', 'rabbit', 'tree', 'mushroom'] }
);
assert.equal(chasingScene.unknown.length, 0);

const detailedCastle = check(
  'Build a tall castle with four towers, twelve windows, two doors, and a flag on top',
  { relation: '', subjects: ['castle'] }
);
assert.equal(detailedCastle.t.towers, 4);
assert.equal(detailedCastle.t.windows, 12);
assert.equal(detailedCastle.t.doors, 2);
assert.ok(detailedCastle.acc.some((item) => item.kind === 'flag'));


const multiVerbScene = check(
  'Create a dog facing a cat while chasing a rabbit',
  { relation: 'facing', subjects: ['dog', 'cat', 'rabbit'] }
);
assert.equal(multiVerbScene.unknown.length, 0);

// Only the two subjects named in the primary interaction should be moved into
// the hand/chase layout; additional scenery remains a separate scene element.

const multiHeldSubjects = scratch.generate('Create a person holding a dragon and a cat');
assert.deepEqual(multiHeldSubjects.blueprint.subjects, ['person', 'dragon', 'cat']);
assert.deepEqual(multiHeldSubjects.blueprint.subjectRelations, ['', 'holding', 'holding']);
assert.equal(multiHeldSubjects.blueprint.interactionScales.length, 3);
assert.ok(multiHeldSubjects.blueprint.interactionScales[1] > 0);
assert.ok(multiHeldSubjects.blueprint.interactionScales[2] > 0);

const holdingWithScenery = scratch.generate(
  'Make a friendly robot holding a small dragon while standing beside a tall castle with two towers'
);
assert.deepEqual(holdingWithScenery.blueprint.subjects, ['robot', 'dragon', 'castle']);
assert.ok(holdingWithScenery.blueprint.interactionScales[1] > 0);
assert.equal(holdingWithScenery.blueprint.interactionScales[2], undefined);

const chaseWithScenery = scratch.generate(
  'Create a fox chasing a rabbit beside a tree'
);
assert.deepEqual(chaseWithScenery.blueprint.subjects, ['fox', 'rabbit', 'tree']);
assert.equal(chaseWithScenery.blueprint.interactionScales[1], 1);
assert.equal(chaseWithScenery.blueprint.interactionScales[2], undefined);


const onTopWithScenery = scratch.generate('Create a star on top of a tree beside a mushroom');
assert.deepEqual(onTopWithScenery.blueprint.subjects, ['tree', 'star', 'mushroom']);
assert.ok(onTopWithScenery.blueprint.interactionScales[1] > 0);
assert.equal(onTopWithScenery.blueprint.interactionScales[2], undefined);

const saddleModel = scratch.generate('Create a child riding a horse with a saddle');
assert.ok(saddleModel.blueprint.acc.includes('saddle'));
assert.equal(saddleModel.unknown.length, 0);
assert.ok(saddleModel.how.some((line) => /saddle/i.test(line)));

console.log('Model Creator natural-language understanding tests passed.');
