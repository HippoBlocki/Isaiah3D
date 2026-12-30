'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { correctionPlan } = require('../lib/modelcreator');

const baseline = {
  blueprint: {
    arch: 'quad',
    traits: { wings: 2, legs: 4 }
  }
};

test('one flag creates three distinct, reviewable improvement strategies', () => {
  const prompt = 'A dragon with two wings and a long tail';
  const note = 'The model is missing its wings and the tail is too short.';
  const plans = [0, 1, 2].map((variant) =>
    correctionPlan(prompt, note, 1, baseline, variant)
  );

  assert.equal(new Set(plans.map((plan) => plan.prompt)).size, 3, JSON.stringify(plans.map((plan) => ({ prompt: plan.prompt, directives: plan.directives }))));
  assert.match(plans[0].reason, /Added|Lengthened|wing|tail/i);
  assert.match(plans[1].reason, /Feature-emphasis attempt/i);
  assert.match(plans[2].reason, /Silhouette-balance attempt/i);
  assert.ok(plans[0].directives.some((directive) => /tail|wing/i.test(directive)));
  assert.ok(plans[1].directives.some((directive) => /wing/i.test(directive)));
  assert.ok(plans[2].directives.some((directive) => /body/i.test(directive)));
});

test('a later report creates a stronger revision instead of repeating the same attempt', () => {
  const first = correctionPlan(
    'A dragon with wings',
    'The wings are missing.',
    1,
    baseline,
    0
  );
  const later = correctionPlan(
    'A dragon with wings',
    'The wings are missing.',
    2,
    baseline,
    0
  );

  assert.notEqual(first.prompt, later.prompt);
  assert.match(later.prompt, /oversized|huge|extra large/i);
});

test('improvement prompts stay within the generator prompt limit', () => {
  const prompt = 'A very detailed dragon with a long winding body, scales, four legs, two wings, horns, a detailed head, a long tail, and a narrow base';
  for (let variant = 0; variant < 3; variant++) {
    const plan = correctionPlan(prompt, 'The wings and tail need to be clearer.', 1, baseline, variant);
    assert.ok(plan.prompt.length <= 300);
    assert.ok(plan.prompt.length >= 2);
  }
});

test('repeat flags still create three distinct candidate prompts', () => {
  const prompt = 'A dragon with wings';
  const note = 'The wings are still too small.';
  const plans = [0, 1, 2].map((variant) =>
    correctionPlan(prompt, note, 2, baseline, variant)
  );
  assert.equal(new Set(plans.map((plan) => plan.prompt)).size, 3, JSON.stringify(plans.map((plan) => ({ prompt: plan.prompt, directives: plan.directives }))));
  assert.ok(!plans[0].directives.some((directive) => /body/.test(directive)), 'A wing-only size complaint must not resize the whole body');
  assert.ok(plans[2].directives.some((directive) => /body/.test(directive)), 'The silhouette candidate must still adjust overall proportions');
});

test('the candidates stay different even when the direct correction already changes the silhouette', () => {
  const plans = [0, 1, 2].map((variant) =>
    correctionPlan('A round dragon with wings', 'It is too round.', 1, baseline, variant)
  );
  assert.equal(new Set(plans.map((plan) => plan.prompt)).size, 3);
});
