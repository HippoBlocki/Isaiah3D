'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeText, normalizeDesignText } = require('../lib/text-normalization');

test('normalizes common conversational typos and contractions', () => {
  assert.equal(normalizeText("I dont know becuase teh model isnt working"), 'I do not know because the model is not working');
});
test('normalizes common model vocabulary misspellings', () => {
  assert.equal(normalizeText('Create a comoto dragon with a printible tongue'), 'Create a komodo dragon with a printable tongue');
});
test('keeps names, quantities, dimensions, negation, and relationships intact', () => {
  const prompt = normalizeDesignText('Make 2 dragons, each with 4 legs, NOT 2, beside a 75mm castle');
  assert.equal(prompt, 'Make 2 dragons, each with 4 legs, NOT 2, beside a 75mm castle');
});
test('does not expand or truncate ordinary input beyond the documented limit', () => {
  assert.equal(normalizeText('  hello   there  '), 'hello there');
  assert.equal(normalizeText('x'.repeat(950)).length, 900);
});
