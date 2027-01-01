'use strict';
// Typo-tolerant word understanding for the assistant, search and Design Studio.
// Standalone on purpose (no database), so core and assistant can both use it.

/* ---- what words mean: many everyday things -> the closest shape we can model ---- */
const SYN = {
  dragon: 'dragon wyvern drake dino dinosaur trex raptor godzilla lizard serpent hydra basilisk gecko iguana',
  animal: 'cat kitten kitty dog puppy pup animal fox bear wolf bunny rabbit hamster mouse rat horse pony unicorn cow pig sheep lamb goat deer elk moose lion tiger leopard cheetah panther elephant giraffe zebra monkey ape gorilla panda koala kangaroo owl bird eagle hawk penguin duck chicken rooster parrot flamingo swan turtle tortoise frog toad snake shark whale dolphin octopus fish crab lobster bee butterfly spider ant ladybug pet creature beast critter squirrel otter seal walrus bat hedgehog raccoon skunk camel llama alpaca',
  robot: 'robot mech android bot cyborg droid transformer automaton alien monster golem',
  vase: 'vase planter pot cup mug bowl jar bottle flowerpot jug pitcher vessel basket bucket candleholder candle lamp lantern urn goblet glass tumbler',
  keychain: 'keychain keyring tag charm badge pendant medallion token coin ornament bookmark magnet nametag necklace',
  tower: 'castle tower lighthouse building house cabin cottage barn church temple pagoda skyscraper fort fortress mansion windmill chess rook cathedral palace bridge',
  car: 'car truck vehicle van racer bus taxi tractor jeep suv motorcycle bike bicycle scooter train locomotive tank bulldozer excavator ambulance firetruck wagon cart',
  rocket: 'rocket spaceship missile shuttle plane airplane jet helicopter drone submarine ufo satellite spacecraft ballon blimp',
  boat: 'boat ship yacht launch sailboat canoe kayak ferry cruiser trawler tugboat motorboat dinghy schooner catamaran vessel',
  stand: 'stand holder dock organizer organiser mount rack shelf tray dispenser bracket hook clip hanger cradle caddy desk phone tablet pen pencil cable controller headphone',
  figurine: 'figurine figure statue sculpture bust toy doll knight wizard sword shield crown trophy heart star skull mask hand ring spinner gnome elf fairy angel dwarf pirate ninja warrior soldier person man woman child baby',
};
const WORD_SHAPE = new Map(); for (const [shape, words] of Object.entries(SYN)) for (const w of words.split(' ')) if (!WORD_SHAPE.has(w)) WORD_SHAPE.set(w, shape);

/* ---- words that must never be "corrected" ---- */
const COMMON = new Set(('about above after again all also always and any are around back because been before being below best between both but can could did does done down each easy else even ever every fast few find for from get give going good great had has have her here him his how into its just keep know large less let like little long look made make many may more most much must need new not now off often old once only other our out over own part pick please put really right same say see she should show small some still such sure take tell than that the their them then there these they thing think this those through too try under until use very want was way well were what when where which while who why will with without would you your yours price cost cheap cheaper pay paid order buy sell ship cancel status track help thanks thank yes no hello hi hey free assistant chatbot chatbots website online download thingiverse creality printables google models').split(' '));

const MORE = 'dollars dollar bucks grams gram height width length tall wide thick inches millimeters centimeters small medium tiny giant mini little articulated colors color price pickup password passwords admin administrator owner login secret address phone email birthday schedule location private personal salary account username'.split(' ');
const alpha = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
const skeleton = (w) => w.replace(/(.)\1+/g, '$1').replace(/[aeiouy]/g, '');
const stem = (w) => (w.length > 4 && /ies$/.test(w) ? w.slice(0, -3) + 'y' : w.length > 4 && /(ses|xes|ches|shes)$/.test(w) ? w.slice(0, -2) : w.length > 3 && /s$/.test(w) && !/ss$/.test(w) ? w.slice(0, -1) : w.length > 5 && /ing$/.test(w) ? w.slice(0, -3) : w);

// Damerau-Levenshtein with an early exit
function dist(a, b, max = 3) {
  if (a === b) return 0; if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = []; for (let i = 0; i <= a.length; i++) { d[i] = [i]; } for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = max + 1;
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      rowMin = Math.min(rowMin, d[i][j]);
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length][b.length];
}
const allowed = (len) => (len <= 3 ? 0 : len <= 6 ? 1 : len <= 9 ? 2 : 3);

// Best vocabulary match for a word, or null.
function closest(word, vocab, skel) {
  const w = alpha(word); if (w.length < 4) return null;
  if (vocab.has(w) || vocab.has(stem(w))) return null;
  const max = allowed(w.length); let best = null, bd = max + 1;
  for (const v of vocab) { if (Math.abs(v.length - w.length) > max + 1) continue; if (v[0] !== w[0] && w.length < 6) continue; const dd = dist(w, v, max + 1); if (dd > max + 1 || (dd > max && skeleton(v) !== skeleton(w))) continue; const cost = dd - (skeleton(v) === skeleton(w) ? 0.5 : 0) - (stem(v) === stem(w) ? 0.25 : 0); if (cost < bd) { bd = cost; best = v; } }
  if (best) return best;
  // missing/extra vowels: "drgn" -> dragon, "elefant" -> elephant
  const sk = skeleton(w); if (sk.length >= 3 && skel.get(sk)?.length === 1 && skel.get(sk)[0][0] === w[0]) return skel.get(sk)[0];
  return null;
}
const skelMap = (vocab) => { const m = new Map(); for (const v of vocab) { const k = skeleton(v); if (k.length >= 3) m.set(k, [...(m.get(k) || []), v]); } return m; };

// Fix misspellings in free text using a vocabulary of words the store knows. Returns the text plus what changed.
function correct(text, vocabWords) {
  const vocab = new Set([...vocabWords, ...WORD_SHAPE.keys(), ...COMMON, ...MORE].map(alpha).filter((w) => w.length >= 3)); const skel = skelMap(vocab);
  const fixes = []; let out = String(text || '').replace(/[A-Za-z]{4,}/g, (tok) => {
    const lw = tok.toLowerCase();
    if (COMMON.has(lw) || (typeof globalThis.__I3D_HAS_WORD === 'function' && globalThis.__I3D_HAS_WORD(lw))) return tok;
    const hit = closest(lw, vocab, skel);
    if (!hit) return tok;
    fixes.push([tok, hit]); return /^[A-Z]/.test(tok) ? hit[0].toUpperCase() + hit.slice(1) : hit;
  });
  out = out.replace(/\bcolour(s?)\b/gi, 'color$1').replace(/\bgrey\b/gi, 'Grey');
  return { text: out, fixes, changed: fixes.length > 0 };
}

// Which shape does this text describe? Understands synonyms, plurals and typos. null if nothing matches.
function shapeFor(text, extraVocab = []) {
  const toks = String(text || '').toLowerCase().match(/[a-z]{3,}/g) || []; const vocab = new Set(WORD_SHAPE.keys()); const skel = skelMap(vocab);
  for (const t of toks) { const hit = WORD_SHAPE.get(t) || WORD_SHAPE.get(stem(t)); if (hit) return hit; }
  for (const t of toks) { if (COMMON.has(t) || t.length < 4) continue; const c = closest(t, vocab, skel); if (c) return WORD_SHAPE.get(c); }
  return null;
}
module.exports = { correct, shapeFor, closest, dist, stem, SYN, WORD_SHAPE, COMMON };
