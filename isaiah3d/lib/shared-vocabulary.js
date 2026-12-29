'use strict';
const path = require('path');
const fs = require('fs');

let Q = null;
let words = null;
let wordsPromise = null;
const definitionMemory = new Map();
const bucketMemory = new Map();
const WORD_ASSET = 'https://assets/english-lexicon.json';
const WORD_ASSET_PATH = path.join(__dirname, '..', 'public', 'english-lexicon.json');
const WORD_MINIMUM = 500000;
const DICTIONARY_BASE = 'https://raw.githubusercontent.com/mhollingshead/open-dictionary/main/api';
const RESTRICTED_SENSE = /\b(?:firearm|gun|rifle|pistol|shotgun|ammunition|cartridge|crossbow|projectile|weapon|knife|dagger|bayonet|grenade|explosive|detonator|missile|bomb|armou?r[- ]piercing|self[- ]defen[cs]e)\b/i;

const SLANG = {
  'rizz': ['Noun', 'Informal slang for personal charm or social confidence, especially when trying to impress someone.'],
  'no cap': ['Phrase', 'Informal slang meaning for real or without exaggerating.'],
  'lowkey': ['Adverb', 'Informal slang meaning somewhat, quietly, or without making a big deal of it.'],
  'highkey': ['Adverb', 'Informal slang meaning strongly, openly, or very much.'],
  'fr': ['Abbreviation', 'Internet slang for for real, used to show agreement or emphasis.'],
  'ngl': ['Abbreviation', 'Internet slang for not going to lie.'],
  'tbh': ['Abbreviation', 'Internet slang for to be honest.'],
  'idk': ['Abbreviation', 'Internet slang for I do not know.'],
  'imo': ['Abbreviation', 'Internet slang for in my opinion.'],
  'iykyk': ['Abbreviation', 'Internet slang for if you know, you know, referring to an inside reference.'],
  'rn': ['Abbreviation', 'Internet slang for right now.'],
  'irl': ['Abbreviation', 'Internet slang for in real life.'],
  'brb': ['Abbreviation', 'Internet slang for be right back.'],
  'wdym': ['Abbreviation', 'Internet slang for what do you mean.'],
  'sus': ['Adjective', 'Slang meaning suspicious or questionable.'],
  'mid': ['Adjective', 'Slang meaning average, unimpressive, or not especially good.'],
  'bet': ['Interjection', 'Informal slang meaning okay, agreed, or you can count on it.'],
  'bruh': ['Interjection', 'Informal expression of surprise, disbelief, frustration, or emphasis.'],
  'ate': ['Verb', 'Slang meaning someone did something very well or impressively.'],
  'slay': ['Verb', 'Informal praise meaning to do something exceptionally well.'],
  'bussin': ['Adjective', 'Slang meaning very good, especially when describing food.'],
  'cooked': ['Adjective', 'Slang meaning exhausted, in trouble, or facing a difficult situation.'],
  'delulu': ['Adjective', 'Playful slang shortened from delusional, often describing an unrealistic idea.'],
  'ghosted': ['Verb', 'Informal slang meaning someone suddenly stopped replying or communicating.'],
  'touch grass': ['Phrase', 'Slang suggesting someone take a break from being online and spend time offline.'],
  'based': ['Adjective', 'Internet slang praising someone for confidently expressing an opinion.'],
  'goat': ['Noun', 'In slang, an abbreviation of greatest of all time, used for someone considered exceptionally good.'],
  'npc': ['Noun', 'Internet slang borrowed from video games, jokingly describing someone as predictable or unoriginal.'],
  'aura': ['Noun', 'In current slang, a person’s perceived presence, confidence, or coolness.'],
  'vibe': ['Noun', 'Informal slang for the mood, feeling, or overall impression of a person, place, or situation.'],
  'cringe': ['Adjective', 'Informal slang describing something awkward or embarrassing.'],
  'yeet': ['Verb', 'Informal slang for throwing something forcefully; also used as an excited exclamation.'],
  'skibidi': ['Slang', 'A playful internet-meme word whose meaning depends heavily on context and is often intentionally silly.'],
  'sigma': ['Noun', 'Internet slang for an independent or self-confident person, often used humorously.'],
  'ratio': ['Noun', 'Social-media slang describing a reply or response that attracts more attention than the post it answers.'],
  'fire': ['Adjective', 'Slang meaning excellent, exciting, or impressive.'],
  'lit': ['Adjective', 'Slang meaning exciting, lively, or excellent.'],
  'salty': ['Adjective', 'Informal slang meaning annoyed or resentful.'],
  'shade': ['Noun', 'Slang for a subtle insult or expression of disrespect.'],
  'tea': ['Noun', 'Slang for gossip or interesting information.'],
  'spill the tea': ['Phrase', 'Slang meaning to share gossip or interesting information.'],
  'flex': ['Verb', 'Slang meaning to show off an achievement or possession.'],
  'clutch': ['Adjective', 'Slang meaning especially helpful or well-timed in an important moment.'],
  'goated': ['Adjective', 'Slang meaning exceptionally good or among the best.'],
  'stan': ['Verb', 'Internet slang meaning to strongly admire or support someone.'],
  'main character energy': ['Phrase', 'Slang for acting with confidence or treating an experience as especially important to oneself.'],
  'rent free': ['Phrase', 'Slang describing a thought or memory that keeps returning to someone’s mind.'],
  'caught in 4k': ['Phrase', 'Internet slang meaning someone was clearly caught doing something, often with evidence.'],
  'brainrot': ['Noun', 'Internet slang for low-quality or highly repetitive online content, or the feeling of consuming too much of it.'],
  'lore': ['Noun', 'Internet slang for the backstory or history behind a person, event, joke, or situation.'],
  'valid': ['Adjective', 'Informal slang meaning understandable, acceptable, or worthy of approval.']
};

const SLANG_EXPANSIONS = [
  ['main character energy', 'confidence and self-assurance'],
  ['spill the tea', 'share the gossip'],
  ['caught in 4k', 'clearly caught doing something'],
  ['rent free', 'stuck in someone’s thoughts'],
  ['touch grass', 'take a break from being online'],
  ['no cap', 'for real, without exaggerating'],
  ['iykyk', 'if you know, you know'],
  ['lowkey', 'somewhat'],
  ['highkey', 'very much'],
  ['rizz', 'personal charm'],
  ['ngl', 'not going to lie'],
  ['tbh', 'to be honest'],
  ['idk', 'I do not know'],
  ['imo', 'in my opinion'],
  ['fr', 'for real'],
  ['rn', 'right now'],
  ['irl', 'in real life'],
  ['brb', 'be right back'],
  ['wdym', 'what do you mean'],
  ['sus', 'suspicious'],
  ['mid', 'mediocre'],
  ['bussin', 'very good'],
  ['delulu', 'unrealistic'],
  ['ghosted', 'stopped replying'],
  ['goated', 'exceptionally good'],
  ['npc', 'predictable or unoriginal'],
  ['brainrot', 'repetitive internet content']
];

const BUILTIN = {
  bolt: {
    word: 'bolt',
    senses: [
      { partOfSpeech: 'Noun', definition: 'A metal fastener with a threaded shaft and a head, commonly secured with a nut.' },
      { partOfSpeech: 'Verb', definition: 'To fasten two or more pieces together using bolts.' }
    ],
    restrictedForModel: true,
    source: 'Isaiah 3D safe glossary',
    sourceUrl: ''
  }
};

const normalize = (value) => String(value || '').toLowerCase().trim().replace(/[’']/g, '').replace(/[^a-z0-9 -]/g, '').replace(/\s+/g, ' ');
const cleanText = (value) => String(value || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/\s+/g, ' ').trim();

function init(db, q) {
  Q = q;
  if (db) db.exec('CREATE TABLE IF NOT EXISTS shared_word_definitions(word TEXT PRIMARY KEY,payload TEXT NOT NULL,source TEXT NOT NULL DEFAULT \'\',updated TEXT NOT NULL,custom INTEGER NOT NULL DEFAULT 0)');
}

function binaryHas(list, word) {
  let lo = 0;
  let hi = list.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const value = list[mid];
    if (value === word) return true;
    if (value < word) lo = mid + 1;
    else hi = mid - 1;
  }
  return false;
}

function hasWord(value) {
  if (!words) return false;
  const word = normalize(value).replace(/ /g, '');
  if (!/^[a-z]+$/.test(word)) return false;
  if (binaryHas(words, word)) return true;
  // Recognize common inflections of entries in the 500K+ base lexicon.
  // This adds broad coverage without storing hundreds of thousands of guessed aliases.
  const bases = new Set();
  if (word.length > 3 && word.endsWith('s')) {
    bases.add(word.slice(0, -1));
    if (word.endsWith('ies')) bases.add(word.slice(0, -3) + 'y');
    if (/(ches|shes|xes|zes)$/.test(word)) bases.add(word.slice(0, -2));
  }
  if (word.length > 4 && word.endsWith('es')) bases.add(word.slice(0, -2));
  if (word.length > 5 && word.endsWith('ing')) {
    const stem = word.slice(0, -3);
    bases.add(stem); bases.add(stem + 'e'); bases.add(stem + stem.slice(-1));
  }
  if (word.length > 4 && word.endsWith('ed')) {
    const stem = word.slice(0, -2);
    bases.add(stem); bases.add(stem + 'e'); bases.add(stem + stem.slice(-1));
  }
  if (word.length > 4 && word.endsWith('er')) {
    const stem = word.slice(0, -2);
    bases.add(stem); bases.add(stem + 'e'); bases.add(stem + stem.slice(-1));
  }
  if (word.length > 5 && word.endsWith('est')) {
    const stem = word.slice(0, -3);
    bases.add(stem); bases.add(stem + 'e'); bases.add(stem + stem.slice(-1));
  }
  if (word.length > 5 && word.endsWith('ly')) bases.add(word.slice(0, -2));
  if (word.length > 6 && word.endsWith('ness')) bases.add(word.slice(0, -4));
  if (word.length > 6 && word.endsWith('ment')) bases.add(word.slice(0, -4));
  for (const base of bases) if (base.length > 2 && binaryHas(words, base)) return true;
  return false;
}

async function loadWords() {
  if (words) return { available: true, count: words.length };
  if (wordsPromise) return wordsPromise;
  wordsPromise = (async () => {
    let list = null;
    try {
      if (globalThis.__ASSETS && typeof globalThis.__ASSETS.fetch === 'function') {
        const response = await globalThis.__ASSETS.fetch(new Request(WORD_ASSET));
        if (response.ok) list = await response.json();
      }
    } catch { /* Local-file fallback below. */ }
    if (!Array.isArray(list)) {
      try {
        if (fs.existsSync(WORD_ASSET_PATH)) list = JSON.parse(fs.readFileSync(WORD_ASSET_PATH, 'utf8'));
      } catch { /* Report the missing asset below. */ }
    }
    if (!Array.isArray(list) || list.length < WORD_MINIMUM) {
      throw new Error('The large English word list is not available in this deployment.');
    }
    words = list.filter((word) => typeof word === 'string' && /^[a-z]+$/.test(word));
    if (words.length < WORD_MINIMUM) throw new Error('The English word list contains fewer than 500,000 valid entries.');
    globalThis.__I3D_HAS_WORD = hasWord;
    return { available: true, count: words.length };
  })().catch((error) => {
    wordsPromise = null;
    throw error;
  });
  return wordsPromise;
}

function slangWords() {
  return Object.keys(SLANG);
}

// Normalize common written dialect and historical-English forms into plain English before intent/search matching.
const DIALECT_EXPANSIONS = [
  // Historical and Shakespearean English
  [/\b(?:yea|ye)\s+olde?\b/gi, 'the old'], [/\bforsooth\b/gi, 'indeed'],
  [/\bprithee\b/gi, 'please'], [/\bwherefore\b/gi, 'why'],
  [/\bwhence\b/gi, 'from where'], [/\bwhither\b/gi, 'to where'],
  [/\bhither\b/gi, 'here'], [/\bthither\b/gi, 'there'],
  [/\bthou\s+art\b/gi, 'you are'], [/\bthou\s+hast\b/gi, 'you have'],
  [/\bthou\s+shalt\b/gi, 'you shall'], [/\bthou\s+wilt\b/gi, 'you will'],
  [/\bthou\b/gi, 'you'], [/\bthee\b/gi, 'you'], [/\bthy\b/gi, 'your'],
  [/\bthine\b/gi, 'yours'], [/\bthyself\b/gi, 'yourself'],
  [/\bthyselves\b/gi, 'yourselves'], [/\byourselves\b/gi, 'yourselves'],
  [/\bdost\b/gi, 'do'], [/\bdoth\b/gi, 'does'], [/\bhast\b/gi, 'have'],
  [/\bhath\b/gi, 'has'], [/\bsaith\b/gi, 'says'], [/\bsayest\b/gi, 'say'],
  [/\bthinkest\b/gi, 'think'], [/\bknowest\b/gi, 'know'], [/\bmakest\b/gi, 'make'],
  [/\bgoest\b/gi, 'go'], [/\bcomest\b/gi, 'come'], [/\bwouldst\b/gi, 'would'],
  [/\bshouldst\b/gi, 'should'], [/\bcouldst\b/gi, 'could'], [/\bwilt\b/gi, 'will'],
  [/\bshalt\b/gi, 'shall'], [/\bcanst\b/gi, 'can'], [/\bmayst\b/gi, 'may'],
  [/\bart\b/gi, 'are'], [/\bwert\b/gi, 'were'], [/\bwere't\b/gi, 'were it'],
  [/\baye\b/gi, 'yes'], [/\bnay\b/gi, 'no'], [/\banon\b/gi, 'soon'],
  [/\bverily\b/gi, 'truly'], [/\bunto\b/gi, 'to'], [/\bbetwixt\b/gi, 'between'],
  [/\bamidst\b/gi, 'among'], [/\baught\b/gi, 'anything'], [/\bnaught\b/gi, 'nothing'],
  [/\bmayhap\b/gi, 'perhaps'], [/\bperchance\b/gi, 'perhaps'],
  [/\b ere\b/gi, ' before'], [/\btwas\b/gi, 'it was'], [/\btis\b/gi, 'it is'],
  [/\b'twas\b/gi, 'it was'], [/\b'tis\b/gi, 'it is'],
  [/\bne'er\b/gi, 'never'], [/\be'er\b/gi, 'ever'], [/\bo'er\b/gi, 'over'],
  [/\b'gainst\b/gi, 'against'], [/\bneath\b/gi, 'beneath'],
  [/\bcome hither\b/gi, 'come here'], [/\bget thee hence\b/gi, 'go away'],
  // Texas and Southern US English
  [/\ball y'all\b/gi, 'all of you'], [/\by'all\b|\byall\b/gi, 'you all'],
  [/\bhowdy\b/gi, 'hello'], [/\bfixin'\s+to\b|\bfixing\s+to\b/gi, 'about to'],
  [/\bmight could\b/gi, 'might be able to'], [/\bought to\b/gi, 'ought to'],
  [/\bover yonder\b|\bout yonder\b/gi, 'over there'], [/\bdown yonder\b/gi, 'down there'],
  [/\bup yonder\b/gi, 'up there'], [/\byonder\b/gi, 'over there'],
  [/\b reckon\b/gi, ' think'], [/\b reckon\b/gi, ' think'],
  [/\bain't\b/gi, 'is not'], [/\b ain't\b/gi, ' is not'],
  [/\bhow come\b/gi, 'why'], [/\bbless your heart\b/gi, 'I understand'],
  [/\bkinfolk\b/gi, 'relatives'], [/\bjeet\b/gi, 'did you eat'],
  [/\bjeet yet\b/gi, 'have you eaten yet'], [/\bfixin\b/gi, 'preparing'],
  [/\b yonder\b/gi, ' over there'], [/\bma'am\b/gi, 'maam'],
  // Australian English
  [/\bg'day\b|\bgday\b/gi, 'hello'], [/\b'arvo\b|\barvo\b/gi, 'afternoon'],
  [/\bbrekkie\b/gi, 'breakfast'], [/\bservo\b/gi, 'gas station'],
  [/\bmozzie\b/gi, 'mosquito'], [/\bute\b/gi, 'utility vehicle'],
  [/\bthongs\b/gi, 'flip-flops'], [/\bbarbie\b/gi, 'barbecue'],
  [/\bMaccas\b/gi, 'McDonalds'], [/\bfooty\b/gi, 'football'],
  [/\bmate\b/gi, 'friend'], [/\bbloke\b/gi, 'man'],
  [/\bsheila\b/gi, 'woman'], [/\brego\b/gi, 'registration'],
  [/\brego\b/gi, 'vehicle registration'], [/\bchockers\b/gi, 'very full'],
  [/\bchock-a-block\b/gi, 'very full'], [/\bstoked\b/gi, 'very pleased'],
  [/\brooted\b/gi, 'exhausted'], [/\b heaps\b/gi, ' lots'],
  [/\bno worries\b/gi, 'it is okay'], [/\bfair dinkum\b/gi, 'genuine'],
  [/\bta\b/gi, 'thanks'], [/\bcuppa\b/gi, 'cup of tea'],
  [/\bloo\b/gi, 'bathroom'], [/\bute\b/gi, 'utility vehicle'],
  // British English
  [/\bqueue\b/gi, 'line'], [/\bcheers\b/gi, 'thanks'],
  [/\bbrilliant\b/gi, 'excellent'], [/\brubbish\b/gi, 'trash'],
  [/\bloo\b/gi, 'bathroom'], [/\bloo roll\b/gi, 'toilet paper'],
  [/\bbrolly\b/gi, 'umbrella'], [/\bholiday\b/gi, 'vacation'],
  [/\bflat\b/gi, 'apartment'], [/\blift\b/gi, 'elevator'],
  [/\bboot of the car\b/gi, 'car trunk'], [/\bbonnet of the car\b/gi, 'car hood'],
  [/\bpetrol\b/gi, 'gasoline'], [/\bchemist\b/gi, 'pharmacy'],
  [/\bjumper\b/gi, 'sweater'], [/\btrainers\b/gi, 'sneakers'],
  [/\bcrisps\b/gi, 'chips'], [/\bchips\b/gi, 'fries'],
  [/\bbiscuits\b/gi, 'cookies'], [/\bsweets\b/gi, 'candy'],
  [/\b aubergine\b/gi, ' eggplant'], [/\bcourgette\b/gi, 'zucchini'],
  [/\b aubergine\b/gi, ' eggplant'], [/\bloo\b/gi, 'bathroom'],
  [/\bblimey\b/gi, 'wow'], [/\bcheeky\b/gi, 'playfully bold'],
  [/\bknackered\b/gi, 'very tired'], [/\bskint\b/gi, 'out of money'],
  [/\bquite\s+chuffed\b/gi, 'pleased'],
  [/\bchuffed\b/gi, 'pleased'], [/\bdaft\b/gi, 'silly'],
  [/\b dodgy\b/gi, ' suspicious'], [/\bqueueing\b/gi, 'standing in line'],
  [/\bwhilst\b/gi, 'while'], [/\bam I right\b/gi, 'do you agree'],
  // Shared informal contractions and pronunciation spellings
  [/\bgoin'\b/gi, 'going'], [/\bworkin'\b/gi, 'working'],
  [/\bwalkin'\b/gi, 'walking'], [/\bthinkin'\b/gi, 'thinking'],
  [/\btryin'\b/gi, 'trying'], [/\bcomin'\b/gi, 'coming'],
  [/\blookin'\b/gi, 'looking'], [/\bgettin'\b/gi, 'getting'],
  [/\bnothin'\b/gi, 'nothing'], [/\bsomethin'\b/gi, 'something'],
  [/\bkinda\b/gi, 'kind of'], [/\bsorta\b/gi, 'sort of'],
  [/\bgonna\b/gi, 'going to'], [/\bwanna\b/gi, 'want to'],
  [/\bgotta\b/gi, 'have to'], [/\blemme\b/gi, 'let me'],
  [/\bgimme\b/gi, 'give me'], [/\bkids\b/gi, 'children'],
  // Common UK/Australian spelling variants, only when they are clear spelling equivalents
  [/\bcolour(s)?\b/gi, 'color$1'], [/\bfavourite\b/gi, 'favorite'],
  [/\bhonour\b/gi, 'honor'], [/\blabour\b/gi, 'labor'],
  [/\bneighbour\b/gi, 'neighbor'], [/\bcentre\b/gi, 'center'],
  [/\bmetre\b/gi, 'meter'], [/\btheatre\b/gi, 'theater'],
  [/\borganise\b/gi, 'organize'], [/\brealise\b/gi, 'realize'],
  [/\brecognise\b/gi, 'recognize'], [/\btravelling\b/gi, 'traveling'],
  [/\btravelled\b/gi, 'traveled'], [/\blearned\b/gi, 'learned'],
  [/\blearnt\b/gi, 'learned'], [/\bdefence\b/gi, 'defense'],
  [/\boffence\b/gi, 'offense'], [/\bgrey\b/gi, 'gray'],
  [/\btyre\b/gi, 'tire'], [/\bcheque\b/gi, 'check'],
  [/\bprogramme\b/gi, 'program'], [/\b aeroplane\b/gi, ' airplane']
];
function expandSlang(text) {
  let output = String(text || '');
  for (const [pattern, expansion] of DIALECT_EXPANSIONS) output = output.replace(pattern, expansion);
  for (const [phrase, expansion] of SLANG_EXPANSIONS) {
    const escaped = phrase.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
    const re = new RegExp('(^|[^a-z0-9])' + escaped + '(?=$|[^a-z0-9])', 'gi');
    output = output.replace(re, (_match, lead) => lead + expansion);
  }
  return output;
}

function isRestrictedDefinitionText(text) {
  return RESTRICTED_SENSE.test(String(text || ''));
}

function sanitizeEntry(raw, fallbackWord) {
  if (!raw || typeof raw !== 'object') return null;
  const word = normalize(raw.word || fallbackWord);
  if (raw.customDefinition) {
    const definition = cleanText(raw.customDefinition);
    if (!definition || isRestrictedDefinitionText(definition)) {
      return { word, senses: [], restrictedForModel: true, source: 'owner-taught definition', sourceUrl: '' };
    }
    return { word, senses: [{ partOfSpeech: 'Meaning', definition }], restrictedForModel: false, source: 'owner-taught definition', sourceUrl: '' };
  }
  const senses = [];
  let restrictedForModel = false;
  for (const etymology of raw.etymologies || []) {
    for (const pos of etymology.partsOfSpeech || []) {
      for (const sense of pos.senses || []) {
        const definition = cleanText(sense.sense);
        if (!definition) continue;
        if (isRestrictedDefinitionText(definition)) {
          restrictedForModel = true;
          continue;
        }
        senses.push({ partOfSpeech: cleanText(pos.partOfSpeech || 'Meaning'), definition, date: cleanText(sense.date || '') });
      }
    }
  }
  return {
    word,
    senses: senses.slice(0, 12),
    restrictedForModel,
    source: 'Open Dictionary, derived from Wiktionary',
    sourceUrl: restrictedForModel ? '' : 'https://en.wiktionary.org/wiki/' + encodeURIComponent(word)
  };
}

function cacheDefinition(word, result, custom) {
  definitionMemory.set(word, result);
  if (!Q || !result) return;
  try {
    Q.run('INSERT OR REPLACE INTO shared_word_definitions(word,payload,source,updated,custom) VALUES(?,?,?,?,?)',
      word, JSON.stringify(result), result.source || '', new Date().toISOString(), custom ? 1 : 0);
  } catch { /* A cache failure must not break the assistant. */ }
}

function getCached(word) {
  if (definitionMemory.has(word)) return definitionMemory.get(word);
  if (!Q) return null;
  try {
    const row = Q.get('SELECT payload,source FROM shared_word_definitions WHERE word=?', word);
    if (!row) return null;
    const entry = JSON.parse(row.payload);
    if (!entry || !Array.isArray(entry.senses)) return null;
    entry.source = row.source || entry.source || 'Saved definition';
    definitionMemory.set(word, entry);
    return entry;
  } catch { return null; }
}

async function dictionaryBucket(first, prefix) {
  const key = first + '/' + prefix;
  if (bucketMemory.has(key)) return bucketMemory.get(key);
  const response = await fetch(DICTIONARY_BASE + '/' + key + '.json');
  if (!response.ok) return null;
  const data = await response.json();
  bucketMemory.set(key, data);
  while (bucketMemory.size > 8) bucketMemory.delete(bucketMemory.keys().next().value);
  return data;
}

async function lookupDefinition(input) {
  const word = normalize(input);
  if (!word || word.length > 48 || !/^[a-z]+(?: [a-z]+)?$/.test(word)) return null;
  const cached = getCached(word);
  if (cached) return cached;
  if (SLANG[word]) {
    const definition = { word, senses: [{ partOfSpeech: SLANG[word][0], definition: SLANG[word][1] }], restrictedForModel: false, source: 'Isaiah 3D slang glossary', sourceUrl: '' };
    cacheDefinition(word, definition, false);
    return definition;
  }
  if (BUILTIN[word]) {
    cacheDefinition(word, BUILTIN[word], false);
    return BUILTIN[word];
  }
  if (word.includes(' ')) return null;
  const candidates = [word];
  if (word.length > 4 && /ies$/.test(word)) candidates.push(word.slice(0, -3) + 'y');
  else if (word.length > 4 && /(ses|xes|ches|shes)$/.test(word)) candidates.push(word.slice(0, -2));
  else if (word.length > 3 && /s$/.test(word) && !/(ss|us|is)$/.test(word)) candidates.push(word.slice(0, -1));
  for (const candidate of [...new Set(candidates)]) {
    try {
      const first = candidate[0];
      const prefix = candidate.length === 1 ? candidate : candidate.slice(0, 2);
      const bucket = await dictionaryBucket(first, prefix);
      const raw = bucket && bucket[candidate];
      if (!raw) continue;
      const result = sanitizeEntry(raw, candidate);
      if (!result) continue;
      cacheDefinition(word, result, false);
      if (candidate !== word) cacheDefinition(candidate, result, false);
      return result;
    } catch { /* Try the next grammatical form; the assistant remains available. */ }
  }
  return null;
}

function saveCustomDefinition(input, meaning, source) {
  const word = normalize(input);
  const definition = cleanText(meaning);
  if (!word || !/^[a-z]+$/.test(word) || !definition || isRestrictedDefinitionText(definition) || !Q) return false;
  const raw = { word, customDefinition: definition };
  const result = sanitizeEntry(raw, word);
  cacheDefinition(word, result, true);
  if (source) {
    result.source = source;
    if (Q) { try { Q.run('UPDATE shared_word_definitions SET source=? WHERE word=?', source, word); } catch { /* ignore */ } }
  }
  return true;
}

function deleteCustomDefinition(input) {
  const word = normalize(input);
  definitionMemory.delete(word);
  if (!Q) return;
  try { Q.run('DELETE FROM shared_word_definitions WHERE word=? AND custom=1', word); } catch { /* Best effort. */ }
}

function definitionTarget(message) {
  const text = String(message || '').trim().replace(/[’]/g, "'");
  const patterns = [
    /^(?:please\s+)?(?:can you\s+)?(?:define|definition of|meaning of)\s+(.+?)[?.!]*$/i,
    /^what does\s+(.+?)\s+mean[?.!]*$/i,
    /^what do\s+(.+?)\s+mean[?.!]*$/i,
    /^(?:what is|what's|whats)\s+(?:a|an|the)?\s*(.+?)[?.!]*$/i,
    /^explain\s+(?:the meaning of\s+)?(.+?)[?.!]*$/i
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;
    let target = normalize(match[1]).replace(/\s+(?:for me|please)$/, '').replace(/^(?:a|an|the)\s+/, '');
    if (target.startsWith('the word ')) target = target.slice(9);
    if (target.startsWith('the term ')) target = target.slice(9);
    if (target && target.length <= 48) return target;
  }
  return '';
}

async function answerDefinitionQuestion(message) {
  const word = definitionTarget(message);
  if (!word) return null;
  const entry = await lookupDefinition(word);
  if (!entry) return null;
  if (!entry.senses.length) return { reply: 'I can’t provide a definition for that request.', links: [], source: 'dictionary' };
  const shown = entry.senses.slice(0, 5);
  const body = shown.map((sense, index) => (index + 1) + '. (' + sense.partOfSpeech + ') ' + sense.definition).join('\n');
  const attribution = entry.source === 'Isaiah 3D slang glossary' || entry.source === 'Isaiah 3D safe glossary'
    ? 'From the Isaiah 3D glossary.'
    : 'Dictionary definitions adapted from Wiktionary via Open Dictionary.';
  return {
    reply: entry.word + ':\n' + body + '\n\n' + attribution,
    links: entry.sourceUrl ? [{ label: 'Dictionary source', url: entry.sourceUrl, external: true }] : [],
    source: 'dictionary'
  };
}

module.exports = {
  init, loadWords, hasWord, slangWords, expandSlang, isRestrictedDefinitionText,
  sanitizeEntry, lookupDefinition, saveCustomDefinition, deleteCustomDefinition,
  definitionTarget, answerDefinitionQuestion
};
