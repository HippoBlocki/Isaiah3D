'use strict';
/* MODEL CREATOR add-on for Isaiah 3D.
   Plug-in glue around lib/scratch*.js (the from-scratch generator):
   - stores the owner's saved corrections ("lessons") and the visitors' "this was not what I wanted" reports,
   - looks at a reference picture the owner shows ("this is what it should have made") and suggests what was missing,
   - adds the admin and visitor routes.  Everything is optional: if this file is removed the site still runs on its built-in shapes. */
const crypto = require('crypto');
const scratch = require('./scratch');
const language = require('./shared-vocabulary');
const designSafety = require('./design-safety');
const aiBrain = require('./ai-brain');

let Q = null, cache = null, ver = 0; const memo = new Map();
const J = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
const nowIso = () => new Date().toISOString();

function init(db, q) {
  Q = q;
  db.exec(`CREATE TABLE IF NOT EXISTS model_lessons(id INTEGER PRIMARY KEY, phrase TEXT NOT NULL, fix_text TEXT DEFAULT '', arch TEXT DEFAULT 'auto', traits TEXT DEFAULT '{}', p TEXT DEFAULT '{}', image TEXT DEFAULT '', notes TEXT DEFAULT '', active INTEGER DEFAULT 1, created TEXT, created_by TEXT DEFAULT '', uses INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS model_reports(id INTEGER PRIMARY KEY, prompt TEXT NOT NULL, note TEXT DEFAULT '', ref_image TEXT DEFAULT '', status TEXT DEFAULT 'open', n INTEGER DEFAULT 1, created TEXT, lesson_id INTEGER DEFAULT 0, taught_attempt_id INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS model_report_attempts(id INTEGER PRIMARY KEY, report_id INTEGER NOT NULL, attempt_no INTEGER NOT NULL, customer_note TEXT DEFAULT '', attempt_prompt TEXT DEFAULT '', attempt_reason TEXT DEFAULT '', attempt_directives TEXT DEFAULT '[]', attempt_how TEXT DEFAULT '[]', attempt_arch TEXT DEFAULT '', attempt_parts INTEGER DEFAULT 0, attempt_error TEXT DEFAULT '', created TEXT, attempt_strategy TEXT DEFAULT '', attempt_blueprint TEXT DEFAULT '{}', attempt_model_json TEXT DEFAULT '[]');
CREATE TABLE IF NOT EXISTS model_unknown_words(word TEXT PRIMARY KEY, occurrences INTEGER DEFAULT 0, first_seen TEXT DEFAULT '', last_seen TEXT DEFAULT '', status TEXT DEFAULT 'unknown', meaning TEXT DEFAULT '', kind TEXT DEFAULT 'main', arch TEXT DEFAULT 'generic', taught_by TEXT DEFAULT '', taught_at TEXT DEFAULT '');`);
  Q = q;
  language.init(db, q);
  const reportColumns = [
    ['attempt_count', 'INTEGER DEFAULT 0'], ['attempt_prompt', "TEXT DEFAULT ''"],
    ['attempt_reason', "TEXT DEFAULT ''"], ['attempt_directives', "TEXT DEFAULT '[]'"],
    ['attempt_how', "TEXT DEFAULT '[]'"], ['attempt_blueprint', "TEXT DEFAULT '{}'"],
    ['attempt_arch', "TEXT DEFAULT ''"], ['attempt_parts', 'INTEGER DEFAULT 0'],
    ['attempt_error', "TEXT DEFAULT ''"], ['attempted_at', "TEXT DEFAULT ''"], ['taught_attempt_id', 'INTEGER DEFAULT 0']
  ];
  for (const [name, type] of reportColumns) { try { db.exec('ALTER TABLE model_reports ADD COLUMN ' + name + ' ' + type); } catch { /* already present */ } }
  for (const [name, type] of [['attempt_strategy', "TEXT DEFAULT ''"], ['attempt_blueprint', "TEXT DEFAULT '{}'"], ['attempt_model_json', "TEXT DEFAULT '[]'"]]) { try { db.exec('ALTER TABLE model_report_attempts ADD COLUMN ' + name + ' ' + type); } catch { /* already present */ } }
  restoreLearnedWords();
  reset();
}
const wordArchs = new Set(['generic','quad','upright','bird','fish','serpent','snail','insect','ghost','snowman','vehicle','craft','vessel','building','vessel2','furniture','plant','food','object','tag','shape']);
function heldShape(meaning) {
  const t = String(meaning || '').toLowerCase();
  if (/ball|sphere|round|orb|globe/.test(t)) return 'ball';
  if (/book|card|paper|flat|rectangular|tablet|phone|sign/.test(t)) return 'flat';
  if (/rod|stick|shaft|long|tool|screwdriver|handle|wand|tube|cylinder/.test(t)) return 'rod';
  return 'box';
}
function restoreLearnedWords() {
  if (!Q) return;
  try {
    for (const row of Q.all("SELECT word,meaning,kind,arch FROM model_unknown_words WHERE status='taught'")) {
      const word = scratch.stem(String(row.word || '').toLowerCase());
      if (!/^[a-z]{3,30}$/.test(word) || language.isRestrictedDefinitionText(row.meaning)) continue;
      if (row.kind === 'held') { scratch.LEX.delete(word); scratch.ACC.set(word, { kind: 'held', at: 'hand', shape: heldShape(row.meaning) }); }
      else { scratch.ACC.delete(word); scratch.LEX.set(word, { arch: wordArchs.has(row.arch) ? row.arch : 'generic', preset: word === 'bolt' ? { kind: 'bolt' } : {}, name: word, word }); }
    }
  } catch { /* static builds may not have a database */ }
}

function definitionArch(entry) {
  const definitions = (entry.senses || []).filter((sense) => /noun/i.test(sense.partOfSpeech || '')).map((sense) => sense.definition).join(' ').toLowerCase();
  if (/\b(bird|avian)\b/.test(definitions)) return 'bird';
  if (/\b(fish|aquatic animal|marine animal)\b/.test(definitions)) return 'fish';
  if (/\b(insect|spider|arachnid)\b/.test(definitions)) return 'insect';
  if (/\b(four-legged|quadruped|mammal|animal)\b/.test(definitions)) return 'quad';
  if (/\b(aircraft|airplane|aeroplane|spacecraft)\b/.test(definitions)) return 'craft';
  if (/\b(boat|ship|watercraft|vessel)\b/.test(definitions)) return 'vessel';
  if (/\b(vehicle|automobile|motor vehicle|car|truck|train)\b/.test(definitions)) return 'vehicle';
  if (/\b(building|house|tower|castle|structure)\b/.test(definitions)) return 'building';
  if (/\b(furniture|chair|table|sofa|bed)\b/.test(definitions)) return 'furniture';
  if (/\b(plant|tree|flower|shrub)\b/.test(definitions)) return 'plant';
  if (/\b(food|fruit|vegetable|dessert)\b/.test(definitions)) return 'food';
  if (/\b(container|cup|bottle|jar|vase|bowl)\b/.test(definitions)) return 'vessel2';
  if (/\b(geometric shape|sphere|cube|cylinder|cone)\b/.test(definitions)) return 'shape';
  if (/\b(object|device|tool|instrument|fastener|utensil|machine|component|part)\b/.test(definitions)) return 'object';
  return null;
}

function hasPhysicalNoun(entry) {
  return (entry.senses || []).some((sense) =>
    /noun/i.test(sense.partOfSpeech || '') &&
    /\b(object|device|tool|instrument|animal|plant|building|vehicle|furniture|container|food|toy|utensil|machine|structure|shape|fastener|component|part)\b/i.test(sense.definition)
  );
}

/* Safe dictionary nouns can become permanent generator vocabulary. Ambiguous
   entries that contain restricted senses are not automatically made printable. */
async function resolvePrompt(prompt) {
  const text = String(prompt || '');
  if (designSafety.isRestrictedPrompt(text)) return { blocked: true };
  const understood = aiBrain.designPrompt(text);
  if (designSafety.isRestrictedPrompt(understood)) return { blocked: true };
  const parsed = scratch.understand(understood, lessons(true)).bp;
  const hasSubject = Array.isArray(parsed.subjects) && parsed.subjects.length > 0;
  if (hasSubject && !/\b(?:holding|carrying)\b/i.test(text)) return { blocked: false };
  const rawWord = (parsed.unknown || []).find((word) => /^[a-z]{3,30}$/.test(word));
  if (!rawWord) return { blocked: false };
  const word = scratch.stem(String(rawWord).toLowerCase());
  if (scratch.LEX.has(word) || scratch.ACC.has(word)) return { blocked: false };
  const entry = await language.lookupDefinition(word);
  if (!entry) return { blocked: false };
  const explicitSafeBolt = word === 'bolt' && /\b(?:fastener|hardware|threaded|nut|washer|machine screw|metal fastener|wood fastener)\b/i.test(text);
  if (entry.restrictedForModel && !explicitSafeBolt) return { blocked: true };
  if (!hasPhysicalNoun(entry)) return { blocked: false };
  const nounSenses = (entry.senses || []).filter((sense) => /noun/i.test(sense.partOfSpeech || ''));
  const meaning = nounSenses.slice(0, 3).map((sense) => sense.definition).join(' ').slice(0, 300);
  if (!meaning || language.isRestrictedDefinitionText(meaning)) return { blocked: true };
  const held = hasSubject;
  const arch = explicitSafeBolt ? 'object' : definitionArch(entry);
  if (!arch || !wordArchs.has(arch) || (arch === 'object' && !explicitSafeBolt)) return { blocked: false };
  if (held) {
    scratch.LEX.delete(word);
    scratch.ACC.set(word, { kind: 'held', at: 'hand', shape: word === 'bolt' ? 'rod' : heldShape(meaning) });
  } else {
    scratch.ACC.delete(word);
    scratch.LEX.set(word, { arch, preset: word === 'bolt' ? { kind: 'bolt' } : {}, name: word, word });
  }
  const stamp = nowIso();
  try {
    Q.run("INSERT INTO model_unknown_words(word,occurrences,first_seen,last_seen,status,meaning,kind,arch,taught_by,taught_at) VALUES(?,0,?,?,'taught',?,?,?,?,?) ON CONFLICT(word) DO UPDATE SET status='taught',meaning=excluded.meaning,kind=excluded.kind,arch=excluded.arch,taught_by=excluded.taught_by,taught_at=excluded.taught_at WHERE model_unknown_words.status<>'taught'",
      word, stamp, stamp, meaning, held ? 'held' : 'main', arch, 'Shared dictionary', stamp);
  } catch { /* Never interrupt a safe preview if the lesson cache is unavailable. */ }
  reset();
  return { blocked: false, learned: true, word };
}


function trackUnknownWords(words) {
  if (!Q || !Array.isArray(words)) return;
  const now = nowIso(), unique = [...new Set(words.map((w) => scratch.stem(String(w || '').toLowerCase())).filter((w) => /^[a-z]{3,30}$/.test(w)))];
  for (const word of unique) {
    try { Q.run(`INSERT INTO model_unknown_words(word,occurrences,first_seen,last_seen,status) VALUES(?,1,?,?,'unknown')
      ON CONFLICT(word) DO UPDATE SET occurrences=occurrences+1,last_seen=excluded.last_seen
      WHERE model_unknown_words.status='unknown'`, word, now, now); } catch { /* never interrupt generation */ }
  }
}
const lessons = (refresh = false) => {
  // Reload the persistent lesson store for each generation request. This keeps
  // newly taught admin lessons and dictionary words visible across requests,
  // workers, and long-lived processes without requiring a restart.
  if (refresh) {
    cache = null;
    // Rehydrate newly taught vocabulary as well as prose lessons on every
    // generation. Another worker or admin session may have added a word since
    // this process started, so its subject/held-item mapping must be refreshed.
    restoreLearnedWords();
  }
  if (cache) return cache;
  try {
    const saved = Q.all('SELECT * FROM model_lessons WHERE active=1 ORDER BY id').map((r) => ({ ...r, traits: J(r.traits, {}), p: J(r.p, {}) }));
    const learned = Q.all("SELECT word,meaning,kind FROM model_unknown_words WHERE status='taught' AND meaning<>''").map((r) => ({ id: 0, phrase: r.word, fix_text: r.kind === 'held' ? '' : r.meaning, arch: 'auto', traits: {}, p: {}, active: 1 }));
    cache = saved.concat(learned);
  } catch { cache = []; }
  return cache;
};

const reset = () => { cache = null; ver++; memo.clear(); };

/* Turn visitor feedback into concrete, printable changes. These are saved as
   draft attempts only; the owner chooses whether to teach a permanent lesson. */
const NUM_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
function correctionPlan(prompt, note, attemptNo = 1, baseline = null, variant = 0) {
  const t = String(note || '').toLowerCase().replace(/[’']/g, "'");
  let directives = []; const reasons = [];
  const add = (phrase, reason) => {
    if (phrase && !directives.includes(phrase)) {
      directives.push(phrase);
      if (reason) reasons.push(reason);
    }
  };
  const arch = baseline?.blueprint?.arch || 'generic';
  const defaults = {
    wing: 2, tail: 1, horn: 2, head: 1, arm: 2, ear: 2, eye: 2, claw: 4,
    leg: arch === 'quad' ? 4 : arch === 'insect' ? 6 : 2
  };
  const mentionsSpecificPart = /\b(?:wings?|tails?|horns?|legs?|heads?|arms?|ears?|eyes?|claws?|neck|feet|hands?)\b/.test(t);
  const explicitlyMentionsBody = /\b(?:body|torso|trunk)\b/.test(t);
  const shouldAdjustWholeBody = !mentionsSpecificPart || explicitlyMentionsBody;
  const countFor = (part, fallback) => {
    const m = t.match(new RegExp(String.raw`\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+` + part + String.raw`s?\b`));
    if (!m) return fallback;
    const numeric = Number(m[1]); const n = Number.isFinite(numeric) ? numeric : NUM_WORDS.indexOf(m[1]);
    return n > 0 ? Math.min(12, n) : fallback;
  };
  const missing = (part) => new RegExp(
    String.raw`\b(?:missing|without|no|lacking|lacks|does not have|doesn.t have|did not include|didn.t include|not enough|needs?|should have|must have|add|include|forgot)\b[^.!?]{0,65}\b` + part + String.raw`s?\b|` +
    String.raw`\b` + part + String.raw`s?\b[^.!?]{0,65}\b(?:missing|not there|absent|left out)\b`
  ).test(t);
  for (const part of ['wing', 'tail', 'horn', 'leg', 'head', 'arm', 'ear', 'eye', 'claw']) {
    if (!missing(part)) continue;
    const count = countFor(part, defaults[part] || 2);
    const phrase = part === 'tail' ? 'long curved tail' : NUM_WORDS[count] + ' ' + part + (count === 1 ? '' : 's');
    const label = part === 'wing' ? 'wings' : part === 'tail' ? 'tail' : part === 'horn' ? 'horns' : part === 'leg' ? 'legs' : part === 'head' ? 'head' : part === 'arm' ? 'arms' : part === 'ear' ? 'ears' : part === 'eye' ? 'eyes' : 'claws';
    add(phrase, 'Added ' + (part === 'tail' ? 'a longer curved tail' : NUM_WORDS[count] + ' ' + label) + ' because the report said that part was missing or insufficient.');
  }
  if (/\b(?:too round|too spherical|too circular|looks? like (?:a )?(?:circle|ball|sphere)|just (?:a )?(?:circle|ball|sphere)|circle instead of|ball instead of|sphere instead of)\b/.test(t)) {
    add('long slender body', 'Changed the proportions away from a round placeholder toward a longer body, based on the circle/ball feedback.');
  }
  if (shouldAdjustWholeBody && /\btoo (?:big|large|huge|oversized)\b/.test(t)) add('smaller body', 'Reduced the overall body size because the report said it was too large.');
  if (shouldAdjustWholeBody && /\btoo (?:small|tiny)\b/.test(t)) add('larger body', 'Increased the overall body size because the report said it was too small.');
  if (shouldAdjustWholeBody && /\btoo (?:thick|bulky|fat|chunky)\b/.test(t)) add('slim body', 'Slimmed the body because the report said it was too bulky.');
  if (shouldAdjustWholeBody && /\btoo (?:thin|skinny|narrow)\b/.test(t)) add('thicker body', 'Made the body thicker because the report said it was too thin.');
  if (/\b(?:tail|tails)\b[^.!?]{0,30}\btoo short\b|\btoo short\b[^.!?]{0,30}\b(?:tail|tails)\b/.test(t)) add('long curved tail', 'Lengthened and curved the tail because the report said it was too short.');
  if (/\b(?:wing|wings)\b[^.!?]{0,30}\btoo small\b|\btoo small\b[^.!?]{0,30}\b(?:wing|wings)\b/.test(t)) add('large wings', 'Enlarged the wings because the report said they were too small.');
  if (/\b(?:neck)\b[^.!?]{0,30}\btoo short\b|\btoo short\b[^.!?]{0,30}\b(?:neck)\b/.test(t)) add('long neck', 'Lengthened the neck because the report said it was too short.');
  if (/\btoo short\b/.test(t) && !/\b(?:tail|neck)\b/.test(t)) add('elongated body', 'Lengthened the body because the report said it was too short.');
  if (/\btoo tall\b/.test(t)) add('shorter body', 'Reduced the height because the report said it was too tall.');
  if (/\b(?:head|heads)\b[^.!?]{0,30}\btoo small\b|\btoo small\b[^.!?]{0,30}\b(?:head|heads)\b/.test(t)) add('large head', 'Made the head larger based on the report.');
  if (/\b(?:head|heads)\b[^.!?]{0,30}\btoo big\b|\btoo big\b[^.!?]{0,30}\b(?:head|heads)\b/.test(t)) add('small head', 'Made the head smaller based on the report.');
  if (/\b(?:not recognizable|does not look like|doesn't look like|looks nothing like|hard to recognize)\b/.test(t)) {
    add('clear defined head and elongated body', 'Reinforced the main silhouette so the subject is easier to recognize.');
  }
  if (!directives.length) {
    const variants = ['elongated body', 'broader body', 'taller body'];
    add(variants[(Math.max(1, attemptNo) - 1) % variants.length], note
      ? 'No specific missing part could be identified, so I tried a different body proportion based on the report.'
      : 'No correction note was supplied, so I tried a different body proportion.');
  }
  // A flag produces three genuinely different candidates, not three copies.
  // Candidate 1 is the direct correction above. Candidate 2 emphasizes a
  // requested feature; candidate 3 changes the overall silhouette.
  if (variant === 1) {
    const source = (String(prompt || '') + ' ' + t).toLowerCase();
    const emphasis = /\b(?:too (?:big|large|huge|oversized))\b/.test(source) ? 'small' : 'large';
    if (/\bwing(?:s)?\b/.test(source)) add(directives.includes(emphasis + ' wings') ? 'wide wings' : emphasis + ' wings', 'Feature-emphasis attempt: made the wings more visually distinct while preserving the requested wing count.');
    else if (/\btail(?:s)?\b/.test(source)) add(emphasis + ' tail', 'Feature-emphasis attempt: made the tail easier to recognize.');
    else if (/\bhorn(?:s)?\b/.test(source)) add(emphasis + ' horns', 'Feature-emphasis attempt: made the horns easier to see.');
    else if (/\bhead(?:s)?\b/.test(source)) add(directives.includes(emphasis + ' head') ? 'wide head' : emphasis + ' head', 'Feature-emphasis attempt: emphasized the head shape.');
    else if (/\b(?:leg|legs|feet)\b/.test(source)) add(emphasis + ' legs', 'Feature-emphasis attempt: made the legs more distinct.');
    else if (/\b(?:arm|arms|hand|hands)\b/.test(source)) add(emphasis + ' arms', 'Feature-emphasis attempt: made the arms more distinct.');
    else if (/\b(?:eye|eyes)\b/.test(source)) add(emphasis + ' eyes', 'Feature-emphasis attempt: emphasized the eyes.');
    else if (/\b(?:ear|ears)\b/.test(source)) add(emphasis + ' ears', 'Feature-emphasis attempt: made the ears more visible.');
    else if (/\b(?:spiral|twist|wand|grip|handle)\b/.test(source)) add('clear spiral detail and textured handle grip', 'Feature-emphasis attempt: reinforced the requested spiral and grip details.');
    else add('clear defined head and recognizable details', 'Feature-emphasis attempt: strengthened the main recognizable features.');
  } else if (variant === 2) {
    const focusedPart = ['wing', 'tail', 'horn', 'leg', 'head', 'arm', 'ear', 'eye', 'claw']
      .find((part) => new RegExp('\\\\b' + part + 's?\\\\b', 'i').test(t));
    if (focusedPart && !explicitlyMentionsBody) {
      add('balanced placement of the ' + focusedPart + 's', 'Feature-balance attempt: adjusted the reported part while preserving the rest of the subject.');
    } else {
      const preferred = arch === 'upright' ? 'tall body' :
        ['quad', 'bird', 'fish', 'serpent', 'insect'].includes(arch) ? 'long slender body' :
        ['vehicle', 'craft', 'vessel'].includes(arch) ? 'long body' :
        ['building', 'plant'].includes(arch) ? 'tall body' : 'broad body';
      const silhouette = directives.includes(preferred) ? (preferred === 'long slender body' ? 'tall body' : 'long slender body') : preferred;
      add(silhouette, 'Silhouette-balance attempt: adjusted the overall proportions while preserving the original subject and requested parts.');
    }
  }
  // Read specific failure types instead of making every repeated correction larger.
  // Counts and part-specific complaints must not accidentally resize the whole subject.
  const partNames = ['wing', 'tail', 'horn', 'leg', 'head', 'arm', 'ear', 'eye', 'claw'];
  const countName = (n) => NUM_WORDS[Math.max(0, Math.min(12, n))] || String(n);
  const currentCount = (part) => {
    const key = part === 'tail' ? 'tail' : part + 's';
    const found = Number(baseline?.blueprint?.traits?.[key] ?? baseline?.blueprint?.traits?.[part]);
    return Number.isFinite(found) && found > 0 ? Math.min(12, Math.round(found)) : (defaults[part] || 2);
  };
  for (const part of partNames) {
    const plural = part + 's';
    const tooMany = new RegExp('\\b(?:too many|too much|extra|duplicate|duplicated)\\b[^.!?]{0,40}\\b' + part + 's?\\b|\\b' + part + 's?\\b[^.!?]{0,40}\\b(?:too many|extra|duplicated)\\b').test(t);
    const tooFew = new RegExp('\\b(?:too few|not enough|more)\\b[^.!?]{0,40}\\b' + part + 's?\\b|\\b' + part + 's?\\b[^.!?]{0,40}\\b(?:too few|not enough)\\b').test(t);
    if (tooMany || tooFew) {
      const next = Math.max(1, Math.min(12, currentCount(part) + (tooFew ? 1 : -1)));
      add(countName(next) + ' ' + plural, (tooFew ? 'Increased' : 'Reduced') + ' the number of ' + plural + ' because the report said there were ' + (tooFew ? 'too few.' : 'too many.'));
    }
    const tooSmall = new RegExp('\\b' + part + 's?\\b[^.!?]{0,35}\\b(?:too small|too short|too thin|hard to see|barely visible)\\b|\\b(?:too small|too short|too thin|hard to see|barely visible)\\b[^.!?]{0,35}\\b' + part + 's?\\b').test(t);
    const tooLarge = new RegExp('\\b' + part + 's?\\b[^.!?]{0,35}\\b(?:too big|too large|too long|too thick|too wide)\\b|\\b(?:too big|too large|too long|too thick|too wide)\\b[^.!?]{0,35}\\b' + part + 's?\\b').test(t);
    if (tooSmall) add('larger more visible ' + plural, 'Enlarged only the ' + plural + ' because the report identified that feature as too small or hard to see.');
    if (tooLarge) add('smaller more compact ' + plural, 'Reduced only the ' + plural + ' because the report identified that feature as too large.');
  }
  if (/\\b(?:upside down|upside-down|backwards|backward|facing away|turned around)\\b/.test(t)) {
    add('upright model with the front facing forward', 'Corrected the model orientation because the report said it was upside down or facing the wrong way.');
  }
  if (/\\b(?:sideways|tilted over|leaning over|lying on its side)\\b/.test(t)) {
    add('upright balanced orientation with a flat stable base', 'Corrected the orientation and stability because the model was described as sideways or tilted.');
  }
  if (/\\b(?:floating|detached|disconnected|separate pieces|parts are separate|not connected|not attached)\\b/.test(t)) {
    add('one connected solid model with all requested parts attached to the main body', 'Connected separate or floating geometry so the result is a single printable model.');
  }
  if (/\\b(?:duplicate objects?|extra objects?|objects? on both sides|missile[- ]like|missile shaped|rocket[- ]like side|repeated side pieces)\\b/.test(t)) {
    add('one central subject without duplicate side objects or missile-like side pods', 'Removed unrequested duplicate side objects and reinforced one central subject.');
  }
  if (/\\b(?:not enough detail|too plain|missing details|hard to recognize|not recognizable|does not look like|doesn.t look like|looks nothing like)\\b/.test(t)) {
    add('clear recognizable silhouette with the defining details of the requested subject', 'Strengthened the recognizable subject silhouette and its defining details.');
  }
  if (/\\b(?:too much detail|too detailed|cluttered|too complicated)\\b/.test(t)) {
    add('clean simplified silhouette without unnecessary extra details', 'Removed unnecessary complexity because the report said the model was too cluttered.');
  }

  // Later reports add clarity to the exact feature mentioned; they never blindly
  // inflate unrelated geometry. Generic reports get a clearer silhouette cue.
  if (attemptNo > 1) {
    const target = partNames.find((part) => new RegExp('\\b' + part + 's?\\b', 'i').test(t));
    const repeatDirective = target
      ? 'clearly visible and well-defined ' + target + 's'
      : 'clearer recognizable silhouette with distinct connected features';
    add(repeatDirective, 'Repeat-feedback adjustment: made the reported feature easier to recognize without enlarging unrelated parts.');
    const extraReason = 'This revision incorporates the earlier report and adds a targeted clarity adjustment (attempt ' + attemptNo + ').';
    if (!reasons.includes(extraReason)) reasons.push(extraReason);
  }
  const suffix = ' ' + directives.join(' ');
  const base = String(prompt || '').trim().slice(0, Math.max(20, 300 - suffix.length));
  return { prompt: (base + suffix).slice(0, 300), directives, reasons, reason: reasons.join(' ') };
}

/** Builds the parts for a description (from scratch). `draft` lets the owner preview an unsaved lesson. */
function build(prompt, draft) {
  prompt = aiBrain.designPrompt(String(prompt || '').replace(/\bref:\S+/g, ' ').replace(/\s+/g, ' ').trim());
  const learned = lessons(true);
  const L = draft ? [{ ...draft, id: 0 }].concat(learned) : learned;
  // Include the live lesson snapshot in the memo key so a newly approved
  // correction cannot accidentally reuse geometry generated before it.
  const lessonKey = crypto.createHash('sha1').update(JSON.stringify(L)).digest('hex');
  const key = ver + '|' + lessonKey + '|' + prompt + '|' + (draft ? JSON.stringify(draft) : '');
  if (memo.has(key)) { const cached = memo.get(key); if (!draft) trackUnknownWords(cached.unknown); return cached; }
  const g = scratch.generate(String(prompt || ''), L);
  if (!draft) trackUnknownWords(g.unknown);
  g.key = crypto.createHash('sha1').update(JSON.stringify([g.parts, g.cuts])).digest('hex').slice(0, 16);
  if (!draft) for (const a of g.applied || []) { try { if (a && a.id) Q.run('UPDATE model_lessons SET uses=uses+1 WHERE id=?', a.id); } catch { /* counter only */ } }
  memo.set(key, g); if (memo.size > 200) memo.delete(memo.keys().next().value);
  return g;
}

/* ---------- looking at the owner's reference picture ---------- */
/* The owner may upload a 3D model (STL) as the "what it should have shown" reference. It is only LOOKED AT (a side silhouette and its sizes);
   the creator then builds its own model like it, from parts. The uploaded model itself is never shown to customers. */
function stlTris(buf) {
  if (buf.length > 84 && buf.readUInt32LE(80) * 50 + 84 === buf.length) return require('./previewmesh').stlToFlat(buf);
  const out = []; const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g; const txt = buf.toString('latin1'); let m; while ((m = re.exec(txt)) && out.length < 9e6) out.push(+m[1], +m[2], +m[3]);
  return Float32Array.from(out);
}
function stlImage(buf) {
  const F = stlTris(buf); if (F.length < 27) throw new Error('empty');
  const mn = [1e30, 1e30, 1e30], mx = [-1e30, -1e30, -1e30]; for (let i = 0; i < F.length; i++) { const a = i % 3; if (F[i] < mn[a]) mn[a] = F[i]; if (F[i] > mx[a]) mx[a] = F[i]; }
  const ext = [0, 1, 2].map((a) => mx[a] - mn[a]); const fa = ext[0] >= ext[1] ? 0 : 1; /* forward axis = longer floor side; Z is up */
  const L = ext[fa], Hh = ext[2], Wd = ext[fa === 0 ? 1 : 0]; const sc = 110 / Math.max(L, Hh, 1e-9); const w = Math.ceil(L * sc) + 6, h = Math.ceil(Hh * sc) + 6; const d = new Uint8ClampedArray(w * h * 4).fill(255);
  const P = (i) => [(F[i * 3 + fa] - mn[fa]) * sc + 3, (mx[2] - F[i * 3 + 2]) * sc + 3];
  for (let t = 0; t < F.length / 9; t++) {
    const a = P(t * 3), b = P(t * 3 + 1), c = P(t * 3 + 2); const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(w - 1, Math.ceil(Math.max(a[0], b[0], c[0]))), y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(h - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      let in2 = true; if (Math.abs(den) > 1e-9) { const u = ((b[1] - c[1]) * (x + .5 - c[0]) + (c[0] - b[0]) * (y + .5 - c[1])) / den, v = ((c[1] - a[1]) * (x + .5 - c[0]) + (a[0] - c[0]) * (y + .5 - c[1])) / den; in2 = u >= -.15 && v >= -.15 && u + v <= 1.15; }
      if (in2) { const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 20; d[i + 3] = 255; }
    }
  }
  /* how many separate things touch the ground (legs / feet), seen from above */
  const G = 40, grid = new Uint8Array(G * G), lim = mn[2] + Hh * .1, o2 = fa === 0 ? 1 : 0;
  for (let t = 0; t < F.length / 9; t++) { const z = [F[t * 9 + 2], F[t * 9 + 5], F[t * 9 + 8]]; if (Math.min(...z) > lim) continue; for (let k = 0; k < 4; k++) { const v = k < 3 ? k : -1; const px = v >= 0 ? F[t * 9 + v * 3 + fa] : (F[t * 9 + fa] + F[t * 9 + 3 + fa] + F[t * 9 + 6 + fa]) / 3, py = v >= 0 ? F[t * 9 + v * 3 + o2] : (F[t * 9 + o2] + F[t * 9 + 3 + o2] + F[t * 9 + 6 + o2]) / 3; const gx = Math.min(G - 1, Math.floor((px - mn[fa]) / (L || 1) * G)), gy = Math.min(G - 1, Math.floor((py - mn[o2]) / (Wd || 1) * G)); grid[gy * G + gx] = 1; } }
  const seen = new Uint8Array(G * G); let feet = 0; for (let i = 0; i < G * G; i++) { if (!grid[i] || seen[i]) continue; let n = 0; const st = [i]; seen[i] = 1; while (st.length) { const c = st.pop(); n++; const cx = c % G, cy = (c / G) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= G || ny >= G) continue; const j = ny * G + nx; if (grid[j] && !seen[j]) { seen[j] = 1; st.push(j); } } } if (n >= 2) feet++; }
  return { w, h, d, feet, dims: [+L.toFixed(1), +Wd.toFixed(1), +Hh.toFixed(1)] }; /* length, width, height */
}
function decode(buf) {
  if (!(buf[0] === 0x89 && buf[1] === 0x50) && !(buf[0] === 0xff && buf[1] === 0xd8)) return stlImage(buf);
  if (buf[0] === 0x89 && buf[1] === 0x50) { const { PNG } = require('pngjs'); const p = PNG.sync.read(buf); return { w: p.width, h: p.height, d: p.data }; }
  const jpeg = require('jpeg-js'); const j = jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 200 }); return { w: j.width, h: j.height, d: j.data };
}
function analyze(buf) {
  const im = decode(buf); const long = Math.max(im.w, im.h), sc = Math.min(1, 110 / long), W = Math.max(8, Math.round(im.w * sc)), H = Math.max(8, Math.round(im.h * sc));
  const px = (x, y) => { const i = ((Math.min(im.h - 1, Math.floor(y / sc))) * im.w + Math.min(im.w - 1, Math.floor(x / sc))) * 4; return [im.d[i], im.d[i + 1], im.d[i + 2], im.d[i + 3]]; };
  const border = []; for (let x = 0; x < W; x++) { border.push(px(x, 0), px(x, H - 1)); } for (let y = 0; y < H; y++) { border.push(px(0, y), px(W - 1, y)); }
  const med = [0, 1, 2].map((c) => border.map((b) => b[c]).sort((a, b) => a - b)[Math.floor(border.length / 2)]); const transparent = border.filter((b) => b[3] < 40).length > border.length * .4;
  const mask = []; let minx = W, maxx = 0, miny = H, maxy = 0, on = 0;
  for (let y = 0; y < H; y++) { const row = []; for (let x = 0; x < W; x++) { const p = px(x, y); const fg = transparent ? p[3] > 100 : Math.hypot(p[0] - med[0], p[1] - med[1], p[2] - med[2]) > 52; row.push(fg ? 1 : 0); if (fg) { on++; minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); } } mask.push(row); }
  if (on < W * H * .02) return { ok: false, reason: 'I could not tell the object from the background. A plain background works best.' };
  const bw = maxx - minx + 1, bh = maxy - miny + 1, aspect = bw / bh;
  const runs = (y0, y1) => { let best = 0; for (let y = y0; y <= y1; y++) { let r = 0, prev = 0; for (let x = minx; x <= maxx; x++) { const v = mask[y][x]; if (v && !prev) r++; prev = v; } best = Math.max(best, r); } return best; };
  const bottom = im.feet || runs(Math.max(miny, maxy - Math.round(bh * .12)), maxy), top = runs(miny + 1, Math.min(maxy, miny + Math.round(bh * .16)));
  const prof = []; const rows = 14; for (let i = 0; i < rows; i++) { const y = miny + Math.round((i + .5) * bh / rows); let lo = W, hi = -1; for (let x = minx; x <= maxx; x++) if (mask[Math.min(H - 1, y)][x]) { lo = Math.min(lo, x); hi = Math.max(hi, x); } prof.push(hi < 0 ? 0 : (hi - lo + 1) / bw); }
  let asym = 0, cnt = 0; for (let y = miny; y <= maxy; y++) for (let x = 0; x < bw / 2; x++) { const a = mask[y][minx + x], b = mask[y][maxx - x]; cnt++; if (a !== b) asym++; } const symmetric = asym / cnt < .12;
  const sideTop = (side) => { let m = 0; for (let y = miny; y < miny + bh * .4; y++) for (let x = 0; x < bw; x++) if (mask[Math.floor(y)][side ? maxx - x : minx + x]) { m = Math.max(m, bw - x); break; } return m / bw; };
  const sugg = { arch: 'auto', traits: {}, p: {}, why: [] };
  const why = (t) => sugg.why.push(t);
  const smooth = prof.every((w, i) => i === 0 || Math.abs(w - prof[i - 1]) < .34) && symmetric;
  if (smooth && bottom <= 1 && top <= 1) { sugg.arch = 'vessel2'; sugg.traits.profile = prof.slice().reverse().map((w, i) => [+(i * (50 / (rows - 1))).toFixed(1), +(w * 22 * (bw / Math.max(bw, bh * .55))).toFixed(1)]); why('The outline is a smooth, symmetrical shape, so I will turn it like a vase using this exact outline.'); }
  else if (bottom >= 3 && aspect > 1.05) { sugg.arch = 'quad'; sugg.traits.legs = Math.min(8, bottom + (bottom % 2 && bottom < 4 ? 1 : 0)); why(`It has ${bottom} things touching the ground and is wider than tall: a walking creature with ${sugg.traits.legs} legs.`); }
  else if (bottom === 2 && aspect < 1) { sugg.arch = 'upright'; why('It stands on two feet and is taller than wide: a standing figure.'); }
  else if (bottom <= 1 && aspect < .75) { sugg.arch = 'upright'; why('It is tall and narrow.'); }
  if (aspect > 1.5) { sugg.p.len = +Math.min(1.8, aspect / 1.3).toFixed(2); why(`It is long (${aspect.toFixed(1)}× wider than tall): longer body.`); }
  if (aspect < .8) { sugg.p.hgt = +Math.min(1.8, 1 / aspect / 1.2).toFixed(2); why(`It is tall (${(1 / aspect).toFixed(1)}× taller than wide): taller body.`); }
  if (top >= 2) { sugg.traits.horns = sugg.traits.horns || 2; why(`There are ${top} points on top: ears, horns or extra heads.`); }
  if (Math.max(sideTop(0), sideTop(1)) > .25 && bottom >= 2) why('Something sticks out near the top at the side: maybe a neck, wings or a trunk.');
  return { ok: true, aspect: +aspect.toFixed(2), legs: bottom, tops: top, symmetric, profile: prof.map((v) => +v.toFixed(2)), suggest: sugg, size: [im.w, im.h], dims: im.dims || null, from: im.dims ? 'model' : 'picture' };
}

/* ---------- routes ---------- */
function install(app, d) {
  const { adminRoute, wrap, bad, str, limited, logActivity, files, previewBin, shapeJob, cleanSpec, sendPrev, saveUpload } = d;
  if (!Q && d.db && d.q) init(d.db, d.q);
  app.post('/api/admin/modelcreator/upload', adminRoute('aiteach', (req, res) => { res.json({ url: saveUpload(req.body?.data, req.body?.kind === 'model' ? 'any' : 'image', req.body?.kind === 'model' ? 30 * 1048576 : 6 * 1048576) }); }));
  /* preview of the owner's uploaded reference model (for side-by-side comparison; admin only) */
  app.post('/api/admin/modelcreator/refpreview', adminRoute('aiteach', wrap(async (req, res) => {
    const m = /^\/uploads\/([\w.-]+\.stl)$/i.exec(String(req.body?.ref || '')); if (!m || !files.has(m[1])) throw bad('That model could not be found.');
    sendPrev(res, await previewBin({ shape: 'figurine', size_mm: 80 }, req.body?.lod, m[1]));
  })));
  const clean = (b = {}) => {
    const traits = {}; for (const [k, v] of Object.entries(b.traits || {})) { if (!/^[a-z]{2,14}$/.test(k)) continue; if (k === 'profile') { if (Array.isArray(v) && v.length >= 2 && v.length <= 40 && v.every((r) => Array.isArray(r) && r.length === 2 && r.every((x) => Number.isFinite(+x)))) traits.profile = v.map((r) => [Math.max(0, Math.min(200, +r[0])), Math.max(.3, Math.min(60, +r[1]))]); continue; } if (typeof v === 'number') traits[k] = Math.max(0, Math.min(30, v)); else if (typeof v === 'string' && /^[a-z]{2,12}$/.test(v)) traits[k] = v; }
    const p = {}; for (const [k, v] of Object.entries(b.p || {})) if (/^[a-zA-Z]{2,10}$/.test(k) && Number.isFinite(+v)) p[k] = Math.max(.25, Math.min(4, +v));
    const ARCHS = ['auto', 'quad', 'upright', 'bird', 'fish', 'serpent', 'snail', 'insect', 'ghost', 'snowman', 'vehicle', 'craft', 'vessel', 'building', 'vessel2', 'furniture', 'plant', 'food', 'object', 'tag', 'shape', 'generic'];
    return { phrase: str(b.phrase, 80), fix_text: str(b.fix_text, 300), arch: ARCHS.includes(b.arch) ? b.arch : 'auto', traits, p, image: /^\/uploads\/[\w.-]+$/.test(b.image || '') ? b.image : '', notes: str(b.notes, 300) };
  };
  /* Each visitor report receives three separate automatic improvement candidates. */
  app.post('/api/design/report', wrap((req, res) => {
    if (limited(req, res, 'mreport', 20, 3600000)) return;
    const prompt = str(req.body?.prompt, 300).trim(); if (prompt.length < 2) throw bad('Please describe what you asked for.');
    const note = str(req.body?.note, 300), ref = /^\/uploads\/[\w.-]+$/.test(req.body?.ref || '') ? req.body.ref : '';
    const ex = Q.get("SELECT id,attempt_count,n,note FROM model_reports WHERE status='open' AND lower(prompt)=lower(?)", prompt);
    let reportId, attemptStart, reportNo;
    if (ex) {
      reportId = ex.id; attemptStart = (+ex.attempt_count || 0) + 1; reportNo = (+ex.n || 1) + 1;
      Q.run("UPDATE model_reports SET n=n+1, note=CASE WHEN ?<>'' THEN ? ELSE note END, ref_image=CASE WHEN ?<>'' THEN ? ELSE ref_image END WHERE id=?", note, note, ref, ref, reportId);
    } else {
      reportNo = 1; attemptStart = 1;
      const inserted = Q.run('INSERT INTO model_reports(prompt,note,ref_image,created,attempt_count) VALUES(?,?,?,?,0)', prompt, note, ref, nowIso());
      reportId = inserted.lastInsertRowid;
    }
    const priorNotes = ex ? Q.all('SELECT DISTINCT customer_note FROM model_report_attempts WHERE report_id=? ORDER BY attempt_no', reportId).map((a) => a.customer_note).filter(Boolean) : [];
    const feedback = [...priorNotes, note].filter(Boolean).join('. ').slice(0, 600) || ex?.note || '';
    let baseline = null;
    try { baseline = build(prompt); } catch { /* record failures per candidate below */ }
    const labels = ['Direct correction', 'Feature emphasis', 'Silhouette balance'];
    const candidates = [];
    for (let variant = 0; variant < 3; variant++) {
      let result = { prompt: '', reason: '', directives: [], how: [], arch: '', parts: 0, blueprint: {}, error: '' };
      try {
        const plan = correctionPlan(prompt, feedback, reportNo, baseline, variant);
        const improved = build(plan.prompt);
        result = {
          prompt: plan.prompt, reason: plan.reason, directives: plan.directives,
          how: (improved.how || []).concat(plan.reasons), arch: improved.arch,
          parts: improved.parts?.length || 0, model: improved.parts || [], blueprint: improved.blueprint || {}, error: ''
        };
      } catch (error) {
        result.error = String(error?.message || error).slice(0, 300);
      }
      const attemptNo = attemptStart + variant;
      const insertedAttempt = Q.run('INSERT INTO model_report_attempts(report_id,attempt_no,customer_note,attempt_prompt,attempt_reason,attempt_directives,attempt_how,attempt_arch,attempt_parts,attempt_error,created,attempt_strategy,attempt_blueprint,attempt_model_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        reportId, attemptNo, note, result.prompt, result.reason, JSON.stringify(result.directives), JSON.stringify(result.how),
        result.arch, result.parts, result.error, nowIso(), labels[variant], JSON.stringify(result.blueprint), JSON.stringify(result.model || []));
      candidates.push({
        id: Number(insertedAttempt.lastInsertRowid), count: attemptNo, strategy: labels[variant],
        prompt: result.prompt, reason: result.reason, directives: result.directives, how: result.how,
        arch: result.arch, parts: result.parts, blueprint: result.blueprint, model: result.model || [], error: result.error
      });
    }
    const primary = candidates[0];
    Q.run('UPDATE model_reports SET attempt_count=?, attempt_prompt=?, attempt_reason=?, attempt_directives=?, attempt_how=?, attempt_blueprint=?, attempt_arch=?, attempt_parts=?, attempt_error=?, attempted_at=? WHERE id=?',
      attemptStart + 2, primary.prompt, primary.reason, JSON.stringify(primary.directives), JSON.stringify(primary.how),
      JSON.stringify(primary.blueprint), primary.arch, primary.parts, primary.error, nowIso(), reportId);
    res.json({ ok: true, report_id: reportId, attempt: primary, attempts: candidates });
  }));
  const state = () => ({
    reports: Q.all("SELECT * FROM model_reports WHERE status='open' ORDER BY n DESC, id DESC LIMIT 100").map((r) => ({
      ...r, attempt_directives: J(r.attempt_directives, []), attempt_how: J(r.attempt_how, []), attempt_blueprint: J(r.attempt_blueprint, {}),
      attempt_history: Q.all('SELECT * FROM model_report_attempts WHERE report_id=? ORDER BY attempt_no DESC LIMIT 30', r.id).map((a) => ({ ...a, attempt_directives: J(a.attempt_directives, []), attempt_how: J(a.attempt_how, []), attempt_blueprint: J(a.attempt_blueprint, {}), attempt_model: J(a.attempt_model_json, []) }))
    })),
    lessons: Q.all('SELECT * FROM model_lessons ORDER BY id DESC').map((r) => ({ ...r, traits: J(r.traits, {}), p: J(r.p, {}) })),
    words: [...scratch.LEX.keys()].length,
    unknown_words: Q.get("SELECT COUNT(*) c FROM model_unknown_words WHERE status='unknown'").c,
  });
  app.get('/api/admin/modelcreator', adminRoute('aiteach', (req, res) => res.json(state())));
  app.get('/api/admin/modelcreator/unknown-words', adminRoute('aiteach', (req, res) => {
    const unknown = Q.all("SELECT word,occurrences,first_seen,last_seen FROM model_unknown_words WHERE status='unknown' ORDER BY occurrences DESC,last_seen DESC LIMIT 300");
    const learned = Q.all("SELECT word,meaning,kind,arch,taught_by,taught_at FROM model_unknown_words WHERE status='taught' ORDER BY taught_at DESC LIMIT 300");
    res.json({ unknown, learned });
  }));
  app.post('/api/admin/modelcreator/unknown-words/teach', adminRoute('aiteach', (req, res) => {
    const word = scratch.stem(str(req.body?.word, 40).trim().toLowerCase());
    const meaning = str(req.body?.meaning, 300).trim();
    if (language.isRestrictedDefinitionText(meaning)) throw bad('That definition cannot be used to teach the model generator.');
    const kind = req.body?.kind === 'held' ? 'held' : 'main';
    const arch = wordArchs.has(req.body?.arch) ? req.body.arch : 'generic';
    if (!/^[a-z]{3,30}$/.test(word)) throw bad('Enter one word using letters only (3–30 characters).');
    if (meaning.length < 3) throw bad('Add a short explanation of what this word means or looks like.');
    const existing = Q.get("SELECT status FROM model_unknown_words WHERE word=?", word);
    if (scratch.LEX.has(word) || scratch.ACC.has(word)) {
      if (!existing || existing.status !== 'taught') throw bad('The model creator already knows this word. Try a different word.');
    }
    if (kind === 'held') { scratch.LEX.delete(word); scratch.ACC.set(word, { kind: 'held', at: 'hand', shape: heldShape(meaning) }); }
    else { scratch.ACC.delete(word); scratch.LEX.set(word, { arch, preset: word === 'bolt' ? { kind: 'bolt' } : {}, name: word, word }); }
    if (existing) Q.run("UPDATE model_unknown_words SET status='taught',meaning=?,kind=?,arch=?,taught_by=?,taught_at=? WHERE word=?", meaning, kind, arch, req.admin.email, nowIso(), word);
    else Q.run("INSERT INTO model_unknown_words(word,occurrences,first_seen,last_seen,status,meaning,kind,arch,taught_by,taught_at) VALUES(?,0,?,?, 'taught',?,?,?,?,?)", word, nowIso(), nowIso(), meaning, kind, arch, req.admin.email, nowIso());
    language.saveCustomDefinition(word, meaning, 'Owner-taught model vocabulary');
    reset(); logActivity(req.admin.email, 'Taught model creator a word', word);
    res.json({ unknown: Q.all("SELECT word,occurrences,first_seen,last_seen FROM model_unknown_words WHERE status='unknown' ORDER BY occurrences DESC,last_seen DESC LIMIT 300"), learned: Q.all("SELECT word,meaning,kind,arch,taught_by,taught_at FROM model_unknown_words WHERE status='taught' ORDER BY taught_at DESC LIMIT 300") });
  }));
  app.delete('/api/admin/modelcreator/unknown-words/:word', adminRoute('aiteach', (req, res) => {
    const word = scratch.stem(str(req.params.word, 40).toLowerCase());
    Q.run("UPDATE model_unknown_words SET status='dismissed' WHERE word=? AND status='unknown'", word); res.json({ ok: true });
  }));
  app.delete('/api/admin/modelcreator/learned-words/:word', adminRoute('aiteach', (req, res) => {
    const word = scratch.stem(str(req.params.word, 40).toLowerCase()), row = Q.get("SELECT status FROM model_unknown_words WHERE word=?", word);
    if (!row || row.status !== 'taught') throw bad('Learned word not found.', 404);
    Q.run("DELETE FROM model_unknown_words WHERE word=?", word); language.deleteCustomDefinition(word); scratch.LEX.delete(word); scratch.ACC.delete(word); reset();
    logActivity(req.admin.email, 'Removed learned model word', word); res.json({ ok: true });
  }));
  /* "what it should have made": the owner's picture is looked at, and what is missing is suggested */
  app.post('/api/admin/modelcreator/analyze', adminRoute('aiteach', (req, res) => {
    const u = String(req.body?.url || ''); const m = /^\/uploads\/([\w.-]+)$/.exec(u); if (!m) throw bad('Upload a picture first.');
    const buf = files.get(m[1]); if (!buf) throw bad('That picture could not be found.');
    let r; try { r = analyze(Buffer.from(buf)); } catch (e) { throw bad('I could not read that picture. Use a PNG or JPG.'); }
    res.json(r);
  }));
  app.post('/api/admin/modelcreator/test', adminRoute('aiteach', async (req, res) => {
    const prompt = str(req.body?.prompt, 300);
    const safety = await resolvePrompt(prompt);
    if (safety.blocked) throw bad('That request cannot be used to generate a 3D model.');
    const g = build(prompt, req.body?.draft ? clean(req.body.draft) : null);
    res.json({ how: g.how, arch: g.arch, notes: g.notes, parts: g.parts.length, unknown: g.unknown });
  }));
  app.post('/api/admin/modelcreator/reports/:id/attempts/:attemptId/preview', adminRoute('aiteach', wrap(async (req, res) => {
    const r = Q.get("SELECT a.attempt_prompt,a.attempt_error FROM model_report_attempts a JOIN model_reports r ON r.id=a.report_id WHERE a.id=? AND r.id=? AND r.status='open'", +req.params.attemptId, +req.params.id);
    if (!r?.attempt_prompt || r.attempt_error) throw bad('This improvement attempt does not have a saved preview.', 404);
    sendPrev(res, await previewBin({ shape: 'scratch', prompt: r.attempt_prompt, size_mm: 80 }, req.body?.lod || 'low'));
  })));
  app.post('/api/admin/modelcreator/reports/:id/preview', adminRoute('aiteach', wrap(async (req, res) => {
    const r = Q.get("SELECT attempt_prompt FROM model_reports WHERE id=? AND status='open'", +req.params.id);
    if (!r?.attempt_prompt) throw bad('This report does not have a saved improvement attempt yet.', 404);
    sendPrev(res, await previewBin({ shape: 'scratch', prompt: r.attempt_prompt, size_mm: 80 }, req.body?.lod || 'low'));
  })));
  /* live 3D preview of a lesson that is not saved yet */
  app.post('/api/admin/modelcreator/preview', adminRoute('aiteach', wrap(async (req, res) => {
    const prompt = str(req.body?.prompt, 300);
    const safety = await resolvePrompt(prompt);
    if (safety.blocked) throw bad('That request cannot be used to generate a 3D model.');
    const draft = clean(req.body?.draft || {}); const spec = { ...cleanSpec({ shape: 'scratch', prompt, size_mm: 80 }), draft };
    sendPrev(res, await previewBin(spec, 'low'));
  })));
  app.post('/api/admin/modelcreator/lessons', adminRoute('aiteach', (req, res) => {
    const c = clean(req.body); if (c.phrase.length < 2) throw bad('Write the words that should trigger this (for example: "pikachu").');
    const reportId = +req.body?.report_id || 0, attemptId = +req.body?.report_attempt_id || 0;
    if (reportId && !Q.get("SELECT id FROM model_reports WHERE id=? AND status='open'", reportId)) throw bad('That report is no longer open.', 404);
    if (attemptId && (!reportId || !Q.get('SELECT id FROM model_report_attempts WHERE id=? AND report_id=?', attemptId, reportId))) throw bad('That improvement attempt does not belong to this report.', 400);
    const r = Q.run('INSERT INTO model_lessons(phrase,fix_text,arch,traits,p,image,notes,created,created_by) VALUES(?,?,?,?,?,?,?,?,?)', c.phrase, c.fix_text, c.arch, JSON.stringify(c.traits), JSON.stringify(c.p), c.image, c.notes, nowIso(), req.admin.email);
    if (reportId) Q.run("UPDATE model_reports SET status='taught', lesson_id=?, taught_attempt_id=? WHERE id=?", r.lastInsertRowid, attemptId, reportId);
    reset(); logActivity(req.admin.email, 'Taught the model creator', c.phrase); res.json(state());
  }));
  app.put('/api/admin/modelcreator/lessons/:id', adminRoute('aiteach', (req, res) => { const c = clean(req.body); Q.run('UPDATE model_lessons SET phrase=?, fix_text=?, arch=?, traits=?, p=?, image=?, notes=?, active=? WHERE id=?', c.phrase, c.fix_text, c.arch, JSON.stringify(c.traits), JSON.stringify(c.p), c.image, c.notes, req.body?.active === 0 || req.body?.active === false ? 0 : 1, +req.params.id); reset(); res.json(state()); }));
  app.delete('/api/admin/modelcreator/lessons/:id', adminRoute('aiteach', (req, res) => { Q.run('DELETE FROM model_lessons WHERE id=?', +req.params.id); reset(); res.json(state()); }));
  app.delete('/api/admin/modelcreator/reports/:id', adminRoute('aiteach', (req, res) => { if (req.params.id === 'all') Q.run("UPDATE model_reports SET status='dismissed' WHERE status='open'"); else Q.run("UPDATE model_reports SET status='dismissed' WHERE id=?", +req.params.id); res.json(state()); }));
}

module.exports = { init, build, lessons, reset, analyze, install, scratch, correctionPlan, resolvePrompt };
