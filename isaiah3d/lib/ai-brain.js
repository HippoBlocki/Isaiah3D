'use strict';
// Shared local knowledge and language layer used by the shopping assistant and 3D model creator.
// Includes retrieval/rules plus a trained statistical intent classifier; it is not a generative neural language model.
const vocabulary = require('./shared-vocabulary');
const multilingual = require('./multilingual');
const aikb = require('./aikb');
const learn = require('./learn');
const { normalizeText, normalizeDesignText } = require('./text-normalization');
const { classifyIntent: classifyNormalizedIntent } = require('./intent-classifier');

function normalizeInput(value) {
  const original = normalizeText(value);
  if (!original) return '';
  // Normalize common conversational spelling and contractions before the existing
  // offline slang and multilingual layers. Keep the original message elsewhere.
  return multilingual.toEnglish(vocabulary.expandSlang(original)).slice(0, 900);
}

function matchKnowledge(value) {
  const text = normalizeInput(value);
  return learn.aliasMatch(text) || aikb.match(text);
}

function classifyIntent(value) {
  return classifyNormalizedIntent(normalizeInput(value));
}
function designPrompt(value) {
  // Keep all numbers, names, dimensions, negation and relationship words intact;
  // only apply the shared offline phrase/dialect normalization.
  const prepared = normalizeDesignText(value);
  const translated = typeof multilingual.toEnglishDesignPrompt === 'function'
    ? multilingual.toEnglishDesignPrompt(prepared)
    : prepared;
  return vocabulary.expandSlang(translated).slice(0, 300);
}

module.exports = { normalizeInput, matchKnowledge, designPrompt, classifyIntent };
