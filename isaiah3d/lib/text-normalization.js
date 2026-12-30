'use strict';

// Small, deterministic language-preparation layer for the offline assistant.
// This is not a language model: it improves noisy input without changing meaning.
const COMMON = new Map(Object.entries({
  'alot':'a lot','becuase':'because','becouse':'because','definately':'definitely',
  'doesnt':'does not','dont':'do not','didnt':'did not','isnt':'is not','arent':'are not',
  'wouldnt':'would not','couldnt':'could not','shouldnt':'should not','cant':'cannot',
  'wont':'will not','ive':'i have','im':'i am','ill':'i will','youre':'you are',
  'theyre':'they are','thats':'that is','whats':'what is','whos':'who is',
  'teh':'the','thier':'their','wierd':'weird','recieve':'receive','seperate':'separate',
  'articulatd':'articulated','articulatedd':'articulated','printible':'printable',
  'printabilty':'printability','komoto':'komodo','comoto':'komodo',
  'elexa':'alexa','alexa':'alexa'
}));
function replaceWords(text) {
  return String(text || '').replace(/[A-Za-z']+/g, word => {
    const lower = word.toLowerCase();
    const fixed = COMMON.get(lower.replace(/'/g, '')) || lower;
    if (word === word.toUpperCase()) return fixed.toUpperCase();
    return word[0] === word[0].toUpperCase()
      ? fixed.charAt(0).toUpperCase() + fixed.slice(1)
      : fixed;
  });
}
function normalizeText(value) {
  return replaceWords(String(value || '').normalize('NFKC'))
    .replace(/[’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 900);
}
function normalizeDesignText(value) {
  // Preserve names, dimensions, quantities, negation, and relationship wording.
  return normalizeText(value).slice(0, 300);
}
module.exports = { normalizeText, normalizeDesignText };
