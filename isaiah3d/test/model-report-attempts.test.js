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
  assert.match(plans[2].reason, /Feature-balance attempt/i);
  assert.ok(plans[0].directives.some((directive) => /tail|wing/i.test(directive)));
  assert.ok(plans[1].directives.some((directive) => /wing/i.test(directive)));
  assert.ok(plans[2].directives.some((directive) => /balanced placement/i.test(directive)));
});

test('repeat feedback strengthens the reported feature without inflating the whole model', () => {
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
  assert.match(later.prompt, /clearly visible and well-defined wings/i);
  assert.doesNotMatch(later.prompt, /oversized|huge|extra large/i);
  assert.doesNotMatch(later.prompt, /oversized body|huge body/i);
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
  assert.ok(plans[2].directives.some((directive) => /balanced placement of the wings/i.test(directive)), 'The alternate candidate should improve the reported feature rather than resize the body');
});

test('the candidates stay different even when the direct correction already changes the silhouette', () => {
  const plans = [0, 1, 2].map((variant) =>
    correctionPlan('A round dragon with wings', 'It is too round.', 1, baseline, variant)
  );
  assert.equal(new Set(plans.map((plan) => plan.prompt)).size, 3);
});


test('corrects excess parts by changing the count rather than enlarging them', () => {
  const plan = correctionPlan(
    'A dragon with four legs and two wings',
    'It has too many legs.',
    1,
    baseline,
    0
  );
  assert.ok(plan.directives.includes('three legs'), JSON.stringify(plan.directives));
  assert.ok(!plan.directives.some((directive) => /oversized|huge|extra large/.test(directive)));
});

test('corrects feature size without changing the whole body', () => {
  const plan = correctionPlan(
    'A dragon with two wings and four legs',
    'The wings are too small.',
    2,
    baseline,
    0
  );
  assert.ok(plan.directives.some((directive) => /larger more visible wings/.test(directive)));
  assert.ok(!plan.directives.some((directive) => /larger body|broad body|tall body/.test(directive)));
});

test('recognizes orientation and disconnected-part failures', () => {
  const plan = correctionPlan(
    'A standing robot with two arms',
    'The model is sideways and the arms are disconnected.',
    1,
    baseline,
    0
  );
  assert.ok(plan.directives.some((directive) => /upright balanced orientation/.test(directive)));
  assert.ok(plan.directives.some((directive) => /one connected solid model/.test(directive)));
});

test('recognizes repeated side objects as unwanted duplicates', () => {
  const plan = correctionPlan(
    'Create one cat',
    'It made duplicate missile-shaped objects on both sides.',
    1,
    baseline,
    0
  );
  assert.ok(plan.directives.some((directive) => /one central subject without duplicate side objects/.test(directive)));
});

test('keeps all candidate corrections distinct and within the prompt limit after repeated feedback', () => {
  const plans = [0, 1, 2].map((variant) =>
    correctionPlan('A dragon with wings and a tail', 'The wings are missing and the tail is too short.', 3, baseline, variant)
  );
  assert.equal(new Set(plans.map((plan) => plan.prompt)).size, 3);
  for (const plan of plans) {
    assert.ok(plan.prompt.length <= 300);
    assert.ok(plan.prompt.length >= 2);
    assert.doesNotMatch(plan.prompt, /oversized|huge|extra large/i);
  }
});

test('a short tail gets lengthened without a contradictory generic size correction', () => {
  const plan = correctionPlan(
    'Create a dragon',
    'The dragon is missing its wings and the tail is too short.',
    1,
    baseline,
    0
  );
  assert.ok(plan.directives.includes('long curved tail'));
  assert.ok(!plan.directives.includes('larger more visible tails'));
  assert.ok(!plan.directives.includes('smaller more compact tails'));
});
