'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const modelcreator = require('../lib/modelcreator');

function setupStore() {
  const store = {
    lessons: [{
      id: 701,
      phrase: 'dragon',
      fix_text: 'two heads',
      arch: 'auto',
      traits: '{}',
      p: '{}',
      active: 1
    }],
    learnedWords: []
  };
  const q = {
    all(sql) {
      if (sql.includes('FROM model_lessons')) return store.lessons.map((row) => ({ ...row }));
      if (sql.includes('FROM model_unknown_words')) return store.learnedWords.map((row) => ({ ...row }));
      return [];
    },
    get() { return undefined; },
    run() { return { changes: 1, lastInsertRowid: 1 }; }
  };
  const db = { exec() {} };
  modelcreator.init(db, q);
  return store;
}

test('every model build reloads approved lesson content and bypasses stale geometry', () => {
  const store = setupStore();

  const first = modelcreator.build('Create a dragon');
  assert.equal(first.blueprint.traits.heads, 2);
  assert.ok(first.applied.includes(701));

  // Simulate another admin session updating the persistent lesson while this
  // process stays alive. The next build must read the new value and re-generate.
  store.lessons[0].fix_text = 'three heads';
  const second = modelcreator.build('Create a dragon');

  assert.equal(second.blueprint.traits.heads, 3);
  assert.ok(second.applied.includes(701));
  assert.notStrictEqual(second, first, 'changed lesson data must bypass the previous memoized result');
});

test('every model build rehydrates newly taught vocabulary from persistent storage', () => {
  const store = setupStore();
  store.lessons = [];
  store.learnedWords.push({
    word: 'xylophone',
    meaning: 'four legs and a long tail',
    kind: 'main',
    arch: 'quad',
    status: 'taught'
  });

  // This word is added after init(), representing a lesson taught by another
  // admin session or worker after the current process was already running.
  const generated = modelcreator.build('Create a xylophone');

  assert.equal(generated.blueprint.arch, 'quad');
  assert.equal(generated.blueprint.subjects[0], 'xylophone');
  assert.equal(generated.blueprint.traits.legs, 4);
  assert.equal(generated.unknown.length, 0);
  assert.ok(generated.applied.includes(0), 'the taught definition should be applied as a live lesson');
});
