'use strict';
// Shared, local knowledge and language layer used by the shopping assistant and 3D model creator.
// This is retrieval + curated rules/lessons, not a newly trained neural network.
const vocabulary = require('./shared-vocabulary');
const multilingual = require('./multilingual');
const aikb = require('./aikb');
const learn = require('./learn');

function normalizeInput(value) {
  const original = String(value || '').normalize('NFKC').slice(0, 900).trim();
  if (!original) return '';
  // Expand known dialect/slang first, then apply the store's offline multilingual vocabulary.
  return multilingual.toEnglish(vocabulary.expandSlang(original)).slice(0, 900);
}

function matchKnowledge(value) {
  const text = normalizeInput(value);
  return learn.aliasMatch(text) || aikb.match(text);
}

function designPrompt(value) {
  // Keep all numbers, names, dimensions, negation and relationship words intact;
  // only apply the shared offline phrase/dialect normalization.
  const translated = typeof multilingual.toEnglishDesignPrompt === 'function'
    ? multilingual.toEnglishDesignPrompt(value)
    : value;
  return vocabulary.expandSlang(translated).slice(0, 300);
}

module.exports = { normalizeInput, matchKnowledge, designPrompt };
