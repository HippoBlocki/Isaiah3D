'use strict';
/* FROM-SCRATCH MODEL CREATOR.
   Nothing here looks up a ready-made model. A description is split into its subject, its parts ("three heads", "long neck",
   "wings"), its proportions ("tall", "chubby", "big ears") and its accessories ("wearing a crown", "holding a sword"). A body plan
   is then BUILT part by part from those words as a list of primitives (ellipsoids, boxes, cylinders, cones, tapered limbs and
   wing plates) that the signed-distance mesher blends into one smooth printable model. Change a word, get a different model.
   Standalone (no database): the owner's saved corrections ("lessons") are passed in. */

const CHARACTER_VOCAB = require('./character-vocabulary');
const MODEL_CATALOG = require('./model-catalog');

const NUMW = { one: 1, single: 1, two: 2, double: 2, twin: 2, pair: 2, three: 3, triple: 3, four: 4, quad: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };

/* ---------------- what words mean ---------------- */
/* name list | body plan | starting traits.  Traits: legs ears snout tail neck horns wings mane trunk tusks hump shell spikes heads eyes ...  Proportions: len hgt leg bulk head neck tail ear wing horn arm snout */
const LEX_SRC = `
dog puppy pup hound wolf coyote|quad|ears=floppy snout=1.1 tail=long
cat kitten kitty housecat lynx|quad|ears=pointy snout=.5 tail=long leg=.9
fox|quad|ears=pointy snout=1.2 tail=fluffy
bear panda grizzly|quad|ears=round snout=.8 tail=short bulk=1.4 leg=.8 len=.9
teddy teddybear|upright|ears=round snout=.6 tail=none bulk=1.3 head=1.3 arm=.8 leg=.7
lion tiger leopard cheetah panther jaguar cougar|quad|ears=round snout=.7 tail=long mane=1
horse pony stallion mare donkey mule|quad|ears=pointy snout=1.4 tail=long leg=1.5 neck=1.8 mane=1 hgt=1.1
unicorn|quad|ears=pointy snout=1.3 tail=long leg=1.5 neck=1.8 mane=1 horns=unicorn
zebra|quad|ears=pointy snout=1.3 tail=long leg=1.4 neck=1.6 mane=1
giraffe|quad|ears=pointy snout=.9 tail=short leg=2.1 neck=4 horns=knobs
cow bull ox buffalo bison|quad|ears=floppy snout=1 tail=long bulk=1.3 horns=small
pig hog boar piglet|quad|ears=floppy snout=.5 tail=curl bulk=1.4 leg=.55 len=.9
sheep lamb goat ram|quad|ears=floppy snout=.8 tail=short bulk=1.25 leg=.9 horns=small
deer elk moose reindeer stag|quad|ears=pointy snout=1 tail=short leg=1.5 neck=1.6 horns=antlers
elephant mammoth|quad|ears=big snout=.4 tail=short bulk=1.5 leg=.9 trunk=1 tusks=1 len=1.1
rhino rhinoceros|quad|ears=pointy snout=.9 tail=short bulk=1.5 leg=.6 horns=unicorn
hippo hippopotamus|quad|ears=round snout=1.1 tail=short bulk=1.7 leg=.45
camel llama alpaca|quad|ears=pointy snout=1 tail=short leg=1.5 neck=2.4 hump=1
rabbit bunny hare|quad|ears=long snout=.4 tail=pom leg=.8 bulk=1.1 len=.8
mouse rat hamster squirrel chipmunk|quad|ears=round snout=.8 tail=long leg=.5 len=.8
monkey ape gorilla chimp|upright|ears=round snout=.5 tail=long bulk=1.3 arm=1.5 leg=.7 head=.9
kangaroo|upright|ears=pointy snout=1 tail=long bulk=1.1 arm=.5 leg=1.1 head=.8
turtle tortoise|quad|ears=none snout=.5 tail=short shell=1 leg=.4 bulk=1.5 len=.9
komodo comoto|quad|tail=long snout=1.2 leg=1.1 bulk=1.15
 dragon wyvern drake|quad|ears=none snout=1 tail=spade neck=1.7 horns=long wings=2 spikes=8 bulk=1.1 leg=.9
dinosaur dino trex raptor godzilla|upright|ears=none snout=1.4 tail=long bulk=1.2 arm=.35 leg=1.2 head=1.4 spikes=0
triceratops stegosaurus|quad|ears=none snout=.9 tail=long bulk=1.3 leg=.6 horns=trike spikes=0
lizard gecko iguana crocodile alligator croc|quad|ears=none snout=1.6 tail=long leg=.4 bulk=.9 len=1.4
hydra|quad|ears=none snout=1 tail=long neck=2 heads=3 horns=small
bird sparrow robin crow raven eagle hawk falcon parrot pigeon dove seagull swallow|bird|tail=fan
duck goose swan|bird|neck=2 tail=short beak=1.1
chicken rooster hen chick|bird|crest=1 tail=fan beak=.7
owl|bird|ears=tufts head=1.2 tail=short beak=.5 bulk=1.2
penguin|bird|upright=1 tail=short beak=.9 bulk=1.2
flamingo|bird|neck=3 leg=3 tail=short
fish goldfish trout salmon tuna bass|fish|fins=1
shark|fish|fins=1 dorsal=1.6 len=1.4 snout=1.2
whale orca|fish|fins=1 len=1.5 bulk=1.5 tail=fluke
dolphin|fish|fins=1 snout=1.3 len=1.3 tail=fluke dorsal=1
snake cobra python viper serpent eel worm|serpent|
snail slug|snail|
bee wasp hornet fly|insect|legs=6 wings=2 antenna=1 stripes=1
ant beetle cockroach bug|insect|legs=6 antenna=1 len=1.1
ladybug ladybird|insect|legs=6 antenna=1 dome=1 spots=1
butterfly moth|insect|legs=6 wings=4 antenna=1 wing=2.4 len=.8
dragonfly|insect|legs=6 wings=4 antenna=0 len=2 wing=1.8
spider tarantula|insect|legs=8 antenna=0 abdomen=1.3 bulk=1.1
scorpion crab lobster|insect|legs=8 antenna=0 claws=1 tail=curl
person man woman boy girl human guy lady kid child king queen prince princess|upright|head=1
knight soldier warrior guard|upright|helmet=1 sword=1 shield=1
wizard mage witch sorcerer sorceress warlock enchanter conjurer magician spellcaster necromancer|upright|hat=wizard cape=1 staff=1 beard=1
pirate|upright|hat=pirate beard=1
ninja|upright|hood=1 sword=1
astronaut spaceman cosmonaut|upright|helmet=bubble pack=1
robot droid android mech cyborg bot|upright|boxy=1 antenna=1 head=1 eyes=2
alien martian|upright|head=1.6 antenna=2 arm=.9 leg=.8 bulk=.8
zombie|upright|arm=1.3 bulk=.9
skeleton|upright|bulk=.5 head=1.1
ghost|ghost|
snowman|snowman|
gnome dwarf elf fairy angel goblin troll|upright|hat=pointed beard=1 head=1.2 leg=.7
cupid|upright|wings=2
mermaid|upright|fishtail=1
car sedan taxi racer|vehicle|kind=car
truck pickup lorry|vehicle|kind=truck
van minivan ambulance|vehicle|kind=van
bus|vehicle|kind=bus
jeep suv|vehicle|kind=jeep
tractor|vehicle|kind=tractor
bulldozer excavator digger|vehicle|kind=digger
train locomotive|vehicle|kind=train
tank|vehicle|kind=tank
bike bicycle|vehicle|kind=bike
motorcycle scooter motorbike|vehicle|kind=moto
airplane plane jet aeroplane airliner|craft|kind=plane
helicopter chopper|craft|kind=heli
drone quadcopter|craft|kind=drone
rocket missile|craft|kind=rocket
spaceship spacecraft shuttle starship|craft|kind=ship
ufo saucer|craft|kind=ufo
balloon blimp airship zeppelin|craft|kind=balloon
boat yacht sailboat canoe kayak ferry trawler tugboat dinghy|vessel|kind=boat
ship cruiser galleon schooner|vessel|kind=ship
submarine|vessel|kind=sub
house home cottage cabin hut bungalow|building|kind=house
castle fortress fort palace|building|kind=castle
tower skyscraper|building|kind=tower
lighthouse|building|kind=lighthouse
windmill|building|kind=windmill
pyramid|building|kind=pyramid
church cathedral temple chapel|building|kind=church
barn|building|kind=barn
igloo|building|kind=igloo
tent|building|kind=tent
shop store building office|building|kind=shop
vase urn|vessel2|kind=vase
cup mug tumbler glass goblet|vessel2|kind=mug
bowl dish|vessel2|kind=bowl
bottle flask jug pitcher|vessel2|kind=bottle
jar pot planter flowerpot canister|vessel2|kind=pot
bucket pail|vessel2|kind=bucket
teapot kettle|vessel2|kind=teapot
lamp lantern candle|vessel2|kind=lamp
trophy|vessel2|kind=trophy
chair stool seat|furniture|kind=chair
table desk|furniture|kind=table
bed|furniture|kind=bed
sofa couch bench|furniture|kind=sofa
shelf bookshelf bookcase|furniture|kind=shelf
tree oak maple|plant|kind=tree
pine fir spruce christmas|plant|kind=pine
palm|plant|kind=palm
flower rose tulip daisy sunflower lily|plant|kind=flower
mushroom toadstool|plant|kind=mushroom
cactus|plant|kind=cactus
cupcake muffin|food|kind=cupcake
donut doughnut|food|kind=donut
burger hamburger sandwich|food|kind=burger
icecream cone|food|kind=icecream
apple pear peach orange fruit|food|kind=apple
pumpkin|food|kind=pumpkin
egg|food|kind=egg
banana|food|kind=banana
cookie biscuit|food|kind=cookie
pizza|food|kind=pizza
cake|food|kind=cake
sword blade dagger knife|object|kind=sword
key|object|kind=key
heart|object|kind=heart
star|object|kind=star
ring|object|kind=ring
crown tiara|object|kind=crown
hammer mallet|object|kind=hammer
axe|object|kind=axe
shield|object|kind=shield
bone|object|kind=bone
arrow|object|kind=arrow
skull|object|kind=skull
anchor|object|kind=anchor
gem diamond crystal|object|kind=gem
cloud|object|kind=cloud
moon|object|kind=moon
sun|object|kind=sun
gift present package parcel|object|kind=gift
keychain tag nametag plaque coaster badge sign medallion|tag|
sphere ball globe orb|shape|kind=sphere
cube box block|shape|kind=cube
cylinder tube|shape|kind=cylinder
cone|shape|kind=cone
torus donutring|shape|kind=torus
spiral twist swirl|shape|kind=spiral
`.trim().split('\n');

/* things you can add to a subject ("wearing a crown", "holding a sword") */
const ACC_SRC = `
hat|hat|top
cap|hat|cap
crown tiara|crown|top
helmet|helmet|top
glasses sunglasses goggles|glasses|face
bow|bow|top
cape cloak robe|cape|back
scarf|scarf|neck
backpack|pack|back
badge emblem medallion|badge|back
sword blade dagger|sword|hand
shield|shield|hand2
staff|staff|hand\nwand|wand|hand\nspellbook book grimoire tome|book|hand
axe|axe|hand
hammer|hammer|hand
umbrella|umbrella|hand
flag|flag|hand
flower|flower|hand
balloon|balloon|hand
bone|bone|mouth
heart|heart|hand
star|star|hand
guitar|guitar|hand
cup mug|mug|hand
`.trim().split('\n');

const TRAIT_WORDS = {
  head: 'heads', wing: 'wings', leg: 'legs', arm: 'arms', eye: 'eyes', horn: 'horns', tail: 'tail', ear: 'ears', antenna: 'antenna', antennae: 'antenna', spike: 'spikes', spine: 'spikes',
  wheel: 'wheels', neck: 'neck', trunk: 'trunk', tusk: 'tusks', mane: 'mane', beak: 'beak', fin: 'fins', claw: 'claws', snout: 'snout', nose: 'snout', roof: 'roof', floor: 'floors', story: 'floors', storey: 'floors',
  tower: 'towers', window: 'windows', chimney: 'chimney', door: 'door', sail: 'sails', mast: 'masts', funnel: 'funnels', hump: 'hump', shell: 'shell', foot: 'feet', feet: 'feet', hand: 'hands', body: 'body', belly: 'belly', wheel_: 'wheels', engine: 'engines', propeller: 'props', rotor: 'props', blade: 'blades', handle: 'handle', lid: 'lid', spout: 'spout', base: 'base', stand: 'base', pedestal: 'base', hole: 'holes', ring: 'rings', layer: 'layers', tier: 'layers', petal: 'petals', branch: 'branches', teeth: 'teeth', tooth: 'teeth', fang: 'teeth', crest: 'crest', fur: 'fur',
};
const STYLE_WORDS = {
  floppy: ['ears', 'floppy'], droopy: ['ears', 'floppy'], pointy: ['ears', 'pointy'], pointed: ['ears', 'pointy'], bunny: ['ears', 'long'], curly: ['tail', 'curl'], curled: ['tail', 'curl'], fluffy: ['tail', 'fluffy'], bushy: ['tail', 'fluffy'], forked: ['tail', 'forked'],
  antlers: ['horns', 'antlers'], antlered: ['horns', 'antlers'], twisted: ['horns', 'spiral'], spiral: ['horns', 'spiral'], curved: ['horns', 'long'],
};
const GLOBAL_ADJ = [
  [/^(tall|lanky|towering)$/, { hgt: 1.3, leg: 1.15 }], [/^(short|squat|stubby|dumpy)$/, { hgt: .8, leg: .8 }], [/^(long|lengthy|elongated|stretched)$/, { len: 1.35 }],
  [/^(fat|chubby|plump|round|rotund|chunky|stocky|big-?bellied|pudgy|portly)$/, { bulk: 1.35 }], [/^(thin|skinny|slim|slender|lean|narrow|scrawny)$/, { bulk: .72 }],
  [/^(cute|chibi|kawaii|baby|adorable|kiddie|toy)$/, { head: 1.45, leg: .75, eye: 1.4 }], [/^(muscular|strong|powerful|buff|burly|mighty|beefy)$/, { bulk: 1.3, arm: 1.2 }], [/^(wide|broad)$/, { bulk: 1.25 }],
];
const SIZE_UP = /^(big|large|huge|giant|enormous|massive|oversized|gigantic|great|long|extra-long|thick|wide|broad|tall)$/, SIZE_DOWN = /^(small|tiny|little|mini|miniature|short|stubby|petite|thin|narrow|slim|stunted)$/;
const FLAGS = [[/^(robotic|mechanical|blocky|boxy|pixel|pixelated|lego|minecraft|cubic|voxel|lowpoly|low-poly|angular|geometric)$/, 'boxy'], [/^(spiky|spikey|spiked|thorny|prickly)$/, 'spiky'], [/^(winged)$/, 'wings'], [/^(flying)$/, 'flying'], [/^(horned)$/, 'horns'], [/^(armored|armoured|armor|armour)$/, 'armor'], [/^(scary|evil|angry|fierce|mean|monstrous|menacing)$/, 'fierce'], [/^(hollow|open|empty)$/, 'hollow'], [/^(smooth|simple|minimal)$/, 'simple'], [/^(articulated|articulating|flexi|flexible|flexible-print-in-place|print-in-place|print-in-place)$/, 'articulated']];
const NOBASE = /\b(no|without)\s+(a\s+)?(base|stand|plinth|pedestal)\b/, WANTBASE = /\b(with|on)\s+(a\s+)?(base|stand|plinth|pedestal|platform)\b/;
const STOP = new Set('a an the of for to in at by is are be it its this that these those who whom whose which what whatever whichever my your our their his her me i you we they he she please make create design build generate want need like some any one just really very quite super kind sort type style model print printed top shaped looking look looks version figure figurine statue sculpture miniature piece item thing object toy small tiny large big huge giant can could would should will then next also still another other same each every both either neither separate visible together apart around from into onto off out up down over through across behind near far above front back middle center centre there here where when as than so because if but or not without has have had do does did been being sitting standing resting positioned located leaning facing walking running'.split(' '));
const COLORS = new Set('black white blue red green purple orange yellow pink grey gray silver gold golden teal brown cyan magenta navy maroon beige tan turquoise violet'.split(' '));
const RELATION_WORDS = {
  holding: 'holding', hold: 'holding', holds: 'holding', held: 'holding', carry: 'holding', carries: 'holding', carrying: 'holding', carried: 'holding', grabbing: 'holding', gripping: 'holding', clutching: 'holding', grasping: 'holding',
  eating: 'eating', eat: 'eating', eats: 'eating', ate: 'eating', eaten: 'eating', munching: 'eating', munched: 'eating', chewing: 'eating', chewed: 'eating', chomping: 'eating', chomped: 'eating', biting: 'eating', bit: 'eating', devouring: 'eating', gobbling: 'eating', nibbling: 'eating',
  fighting: 'fighting', fight: 'fighting', fought: 'fighting', battling: 'fighting', battled: 'fighting', battles: 'fighting', wrestling: 'fighting', wrestles: 'fighting', dueling: 'fighting', dueled: 'fighting', attacking: 'fighting', versus: 'fighting', vs: 'fighting', against: 'fighting', confronting: 'fighting', sparring: 'fighting',
  riding: 'riding', ride: 'riding', rides: 'riding', rode: 'riding', ridden: 'riding', mounting: 'riding', mounted: 'riding',
  chasing: 'chasing', chase: 'chasing', chases: 'chasing', chased: 'chasing', pursuing: 'chasing', pursues: 'chasing', pursued: 'chasing', following: 'chasing', follows: 'chasing', followed: 'chasing',
  facing: 'facing', face: 'facing', faces: 'facing', looking: 'facing', staring: 'facing', gazing: 'facing',
};
const CONNECT = new Set('with wearing dressed hold holds held holding carry carries carried carrying grabbing gripping clutching grasping eating eat eats ate eaten munching munched chewing chewed chomping chomped biting bit devouring gobbling nibbling fighting fight fought battling battled battles wrestling wrestles dueling dueled attacking versus vs against confronting sparring riding ride rides rode ridden mounting mounted chasing chase chases chased pursuing pursues pursued following follows followed facing face faces looking staring gazing has have having plus featuring using sporting rocking and on under beside alongside'.split(' '));

const LEX = new Map(), ACC = new Map();
for (const line of LEX_SRC) { const [names, arch, pre] = line.split('|'); const preset = {}; for (const kv of (pre || '').trim().split(/\s+/).filter(Boolean)) { const [k, v] = kv.split('='); preset[k] = isNaN(+v) ? v : +v; } for (const n of names.trim().split(/\s+/)) if (!LEX.has(n)) LEX.set(n, { arch, preset, name: names.trim().split(/\s+/)[0], word: n, species: CHARACTER_VOCAB.speciesByWord[n] || null }); }
for (const line of ACC_SRC) { const [names, kind, at] = line.split('|'); for (const n of names.split(' ')) ACC.set(n, { kind, at }); }
for (const [word, entry] of Object.entries(CHARACTER_VOCAB.entries)) {
  if (!LEX.has(word)) LEX.set(word, { ...entry });
}
for (const [word, entry] of MODEL_CATALOG.entries) {
  const existing = LEX.get(word);
  if (!existing) LEX.set(word, { ...entry });
  else if (entry.species && !existing.species) LEX.set(word, { ...existing, species: entry.species });
}
for (const [word, species] of Object.entries(MODEL_CATALOG.speciesByWord)) {
  const existing = LEX.get(word);
  if (existing && !existing.species) LEX.set(word, { ...existing, species });
}

/* ---------------- tiny helpers ---------------- */
const stem = (w) => (w.length > 4 && /ies$/.test(w) ? w.slice(0, -3) + 'y' : w.length > 4 && /(ses|xes|ches|shes)$/.test(w) ? w.slice(0, -2) : w.length > 3 && /s$/.test(w) && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w);
function lev(a, b, max = 2) { if (Math.abs(a.length - b.length) > max) return max + 1; const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; }
function lookup(word) {
  if (LEX.has(word)) return LEX.get(word); const s = stem(word); if (LEX.has(s)) return LEX.get(s);
  if (word.length >= 4) { let best = null, bd = 9; const lim = word.length >= 7 ? 2 : 1; for (const [k, v] of LEX) { if (k.length < 4) continue; const d = lev(s, k, lim); if (d <= lim && d < bd) { best = v; bd = d; } } if (best) return best; }
  return null;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------------- understanding a description ---------------- */
function understand(text, lessons = []) {
  const notes = []; let raw = String(text || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9\s'-]/g, ' ');
  // Normalize natural-language bridges before token parsing. These phrases
  // describe relationships between requested parts/subjects rather than nouns.
  const bridgeAliases = [
    [/\b(?:as well as|plus also)\b/g, ' and '],
    [/\b(?:along with|together with|in addition to|alongside|beside|next to|side by side with)\b/g, ' with '],
    [/\b(?:attached to|connected to|joined to|stuck to|fastened to)\b/g, ' with '],
    [/\b(?:on top of|sitting on top of|standing on top of|placed on top of)\b/g, ' on '],
    [/\b(?:underneath|beneath|below)\b/g, ' under '],
    [/\b(?:holding onto|holds|held by|being held by|carried by)\b/g, ' holding '],
    [/\b(?:grabs|grabbed|gripping|clutching|grasps|grasping)\b/g, ' holding '],
    [/\b(?:eats|ate|eaten|chews|chewed|chewing|chomps|chomped|chomping|munches|munched|gobbles|gobbled|nibbles|nibbled|devours|devoured|consumes|consumed|snacking on|takes a bite of|taking a bite of)\b/g, ' eating '],
    [/\b(?:battles against|fights against|fought against|goes up against|going up against|duels with|duelled with)\b/g, ' fighting '],
    [/\b(?:is chasing|are chasing|chases|chased|pursues|pursued|pursuing|follows|followed|following)\b/g, ' chasing '],
    [/\b(?:faces|facing|looks at|looking at|stares at|staring at|gazes at|gazing at)\b/g, ' facing '],
    [/\b(?:rides|rode|riding on|riding)\b/g, ' riding '],
    [/\b(?:sits on|sitting on|stands on|standing on|rests on|resting on|perches on|perched on|placed on|positioned on|stacked on)\b/g, ' on '],
    [/\b(?:dressed in|dressed with|wears|wearing)\b/g, ' wearing '],
    [/\b(?:while|whilst|as it|as they|that is|which is|who is|who's|that's|which's)\b/g, ' '],
    [/\b(?:in front of|in the back of|at the side of)\b/g, ' with '],
  ];
  for (const [pattern, replacement] of bridgeAliases) raw = raw.replace(pattern, replacement);
  // Keep decorative markings as features rather than misreading their words as separate objects.
  raw = raw.replace(/\blightning[\s-]+bolt\b/g, ' lightningbolt ');
  raw = raw.replace(/\b(?:on|onto)\s+(?:the|his|her|its)\s+cape\b/g, ' ');
  raw = raw.replace(/\bprint[- ]in[- ]place\b/g, 'articulated');
  const applied = [];
  for (const L of lessons) { if (!L || L.active === 0) continue; const toks = String(L.phrase || '').toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length > 1 && !STOP.has(x)).map(stem); if (!toks.length) continue; const have = new Set(raw.split(/[^a-z0-9]+/).map(stem)); if (toks.every((t) => have.has(t) || [...have].some((h) => h.length > 4 && t.length > 4 && lev(h, t, 1) <= 1))) applied.push(L); }
  applied.sort((a, b) => String(b.phrase).length - String(a.phrase).length);
  for (const L of applied.slice(0, 2)) if (L.fix_text) raw += ' ' + String(L.fix_text).toLowerCase().replace(/[^a-z0-9\s'-]/g, ' ');
  raw = raw.replace(/\bkomodo\s+dragon\b/g, 'komodo').replace(/\bcomoto\s+dragon\b/g, 'komodo');
  for (const [phrase, token] of [...CHARACTER_VOCAB.phraseAliases, ...(MODEL_CATALOG.phraseAliases || [])]) {
    const pattern = phrase.split(/\s+/).join('\\s+');
    raw = raw.replace(new RegExp('\\b' + pattern + '\\b', 'g'), token);
  }
  raw = raw.replace(/\b(ice cream)\b/g, 'icecream').replace(/\bteddy bear\b/g, 'teddy').replace(/\bhot air balloon\b/g, 'balloon').replace(/\bspace ?ship\b/g, 'spaceship').replace(/\bt[- ]rex\b/g, 'trex').replace(/\bsnow ?man\b/g, 'snowman').replace(/\b(?:christmas|xmas) tree\b/g, 'pine').replace(/\blady ?bug\b/g, 'ladybug').replace(/\bflying saucer\b/g, 'ufo').replace(/\bkey ?chain\b/g, 'keychain').replace(/\bname ?tag\b/g, 'nametag').replace(/\blight ?house\b/g, 'lighthouse').replace(/\bwind ?mill\b/g, 'windmill').replace(/\bcup ?cake\b/g, 'cupcake').replace(/\bpickup truck\b/g, 'truck').replace(/\bmotor ?cycle\b/g, 'motorcycle').replace(/\bbook ?shelf\b/g, 'shelf').replace(/\bflower ?pot\b/g, 'flowerpot').replace(/\btea ?pot\b/g, 'teapot');
  // Common compound collectible names describe one object, not two separate subjects.
  // Keep these aliases explicit so a phrase such as "Yoshi egg" builds an egg,
  // rather than accidentally building a Yoshi figure and dropping the egg.
  raw = raw.replace(/\b(?:yoshi(?:s)?|dragon|dinosaur|bird|snake)\s+egg\b/g, 'egg');
  /* "three-headed", "six legged", "two winged" */
  const tok = []; const comp = raw.replace(/\b([a-z]+)[- ](headed|legged|winged|eyed|armed|tailed|horned|wheeled|storied|storey|story|floored)\b/g, (m, n, k) => { const c = NUMW[n] || (isNaN(+n) ? 0 : +n); if (!c) return m; return ` ${c} ${({ headed: 'head', legged: 'leg', winged: 'wing', eyed: 'eye', armed: 'arm', tailed: 'tail', horned: 'horn', wheeled: 'wheel', storied: 'floor', storey: 'floor', story: 'floor', floored: 'floor' })[k]} `; });
  for (const w of comp.replace(/-/g, ' ').split(/\s+/).filter(Boolean)) tok.push(w);

  // Extract physical details from the customer's original wording as well as normalized text.
  // Alias expansion and token cleanup must never erase a requested feature.
  const featureSource = String(text || '').toLowerCase().replace(/[^a-z0-9\s'-]/g, ' ');
  const featureText = featureSource + ' ' + raw;
  const requestedFeatures = {
    scar: /\bscar\b/.test(featureText),
    tongue: /\btongue\b/.test(featureText),
    forkedTongue: /\bforked\s+tongue\b/.test(featureText),
    spiral: /\b(?:spiral|spirals|twisting|twisted)\b/.test(featureText),
    grip: /\b(?:grip|place to grip|handle)\b/.test(featureText),
    capeOnBack: /\bcape\b[^.!?]{0,80}\b(?:on|across|over|draped over)\b[^.!?]{0,28}\b(?:his|her|its|the)?\s*(?:upper\s+)?back\b|\b(?:on|across|over)\s+(?:(?:his|her|its|the)\s+)?(?:upper\s+)?back\b[^.!?]{0,60}\bcape\b/.test(featureText),
    lightningBolt: /\blightning[\s-]*bolt\b/.test(featureText),
  };
  const featureWords = new Set(['scar', 'forehead', 'tongue', 'forked', 'spiral', 'spirals', 'twisting', 'twisted', 'grip', 'handle', 'place', 'separate', 'lightningbolt', 'side', 'front', 'chest', 'head', 'leg', 'mouth', 'left', 'right']);
  const bp = { subject: null, subjects: [], arch: 'generic', preset: {}, t: {}, p: {}, flags: {}, acc: [], unknown: [], relation: '', base: null, count: 1, size: null, features: requestedFeatures };
  const layerReference = featureSource.match(/\b(?:over|on top of|on the outside of)\s+(?:(?:the|his|her|its)\s+)?(cape|backpack|scarf)\b/);
  const layerReferenceKind = layerReference ? (layerReference[1] === 'backpack' ? 'pack' : layerReference[1]) : null;
  const bump = (obj, k, f) => { obj[k] = (obj[k] || 1) * f; };
  let connector = '', pendNum = 0, pendAdj = [], last = null, globalPend = [];
  const traitKey = (w) => TRAIT_WORDS[w] || TRAIT_WORDS[stem(w)];
  const addSubject = (e, adj, cnt) => {
    const identity = String(e.word || e.name || '').toLowerCase();
    // Later descriptive clauses repeat a character's name without adding
    // another character ("A fighting B, with A having long arms").
    const repeated = identity && connector !== 'fighting'
      ? bp.subjects.find((subject) => String(subject.word || subject.name || '').toLowerCase() === identity)
      : null;
    if (repeated) {
      repeated.adj = [...new Set([...(repeated.adj || []), ...adj])];
      repeated.cnt = Math.max(+repeated.cnt || 1, cnt || 1);
      return repeated;
    }
    const s = { ...e, adj: adj.slice(), cnt: cnt || 1 };
    bp.subjects.push(s);
    if (!bp.subject) { bp.subject = s; bp.arch = e.arch; bp.preset = { ...e.preset }; }
    return s;
  };
  for (let i = 0; i < tok.length; i++) {
    const w = tok[i];
    if (featureWords.has(w) && !(['head', 'leg'].includes(w) && pendNum > 0)) continue;
    if (/^\d+$/.test(w)) { pendNum = clamp(+w, 0, 99); globalPend.push(...pendAdj); pendAdj = []; continue; }
    if (NUMW[w] && !(w === 'one' && ACC.has(tok[i + 1]))) { pendNum = NUMW[w]; globalPend.push(...pendAdj); pendAdj = []; continue; }
    if (CONNECT.has(w)) {
      connector = w;
      if (RELATION_WORDS[w]) bp.relation = RELATION_WORDS[w];
      else if (w === 'with' || w === 'beside' || w === 'alongside') bp.relation = bp.relation || 'with';
      pendAdj = []; globalPend = []; pendNum = 0; continue;
    }
    if (COLORS.has(w) || STOP.has(w)) { if (SIZE_UP.test(w) || SIZE_DOWN.test(w)) pendAdj.push(w); continue; }
    let f = FLAGS.find(([re]) => re.test(w)); if (f) { bp.flags[f[1]] = true; continue; }
    if (STYLE_WORDS[w]) { const [k, v] = STYLE_WORDS[w]; bp.t[k] = v; continue; }
    const g = GLOBAL_ADJ.find(([re]) => re.test(w)); if (g) { pendAdj.push(w); continue; }
    if (SIZE_UP.test(w) || SIZE_DOWN.test(w)) { pendAdj.push(w); continue; }
    const tk = traitKey(w);
    const ent = lookup(w), accE = ACC.get(w) || ACC.get(stem(w));
    // Do not parse the second mention of a wearable support as a second accessory
    // (for example, the final "cape" in "a cape with a badge over the cape").
    if (accE && layerReferenceKind === accE.kind && bp.acc.some((existing) => existing.kind === accE.kind)) continue;
    /* accessories: after with/wearing/holding... and the subject already exists */
    if (accE && bp.subject && (CONNECT.has(connector) || connector === '')) { if (!(ent && !CONNECT.has(connector) && connector !== 'and')) { bp.acc.push({ ...accE, name: w, cnt: pendNum || 1, adj: pendAdj.slice() }); pendNum = 0; pendAdj = []; continue; } }
    if (tk && !(ent && !bp.subject && ['tower', 'ring', 'blade', 'base', 'stand', 'shell', 'body', 'roof'].indexOf(w) < 0)) {
      /* a part of the subject */
      const cnt = pendNum; bp.t[tk] = tk === 'tail' || tk === 'neck' || tk === 'snout' || tk === 'trunk' || tk === 'beak' || tk === 'hump' || tk === 'shell' || tk === 'mane' || tk === 'roof' || tk === 'chimney' || tk === 'door' || tk === 'base' || tk === 'handle' || tk === 'lid' || tk === 'spout' || tk === 'crest' || tk === 'belly' || tk === 'body' ? (bp.t[tk] && typeof bp.t[tk] === 'string' ? bp.t[tk] : 1) : (cnt || bp.t[tk] || (tk === 'wings' || tk === 'horns' || tk === 'ears' || tk === 'antenna' || tk === 'arms' || tk === 'eyes' || tk === 'fins' || tk === 'tusks' || tk === 'blades' || tk === 'props' ? 2 : tk === 'spikes' ? 8 : tk === 'legs' ? 4 : tk === 'wheels' ? 4 : tk === 'heads' ? 1 : tk === 'floors' ? 2 : 2));
      if (tk === 'base') bp.base = true;
      if (tk === 'tail' || tk === 'neck') bp.t[tk] = bp.t[tk] || 1;
      const sk = ({ heads: 'head', wings: 'wing', legs: 'leg', arms: 'arm', eyes: 'eye', horns: 'horn', ears: 'ear', spikes: 'spk', wheels: 'wheel', tusks: 'tusk', fins: 'fin', props: 'prop', blades: 'blade', antenna: 'ant', trunk: 'trunk', snout: 'snout', beak: 'beak', neck: 'neck', tail: 'tail', roof: 'roof', towers: 'tower', floors: 'floor', mane: 'mane', feet: 'feet', hands: 'hand', body: 'len', belly: 'belly', handle: 'handle', windows: 'win', claws: 'claw', teeth: 'teeth' })[tk];
      for (const a of pendAdj) { const up = SIZE_UP.test(a), dn = SIZE_DOWN.test(a); if (sk) { bump(bp.p, sk, up ? 1.55 : dn ? 0.62 : 1); } const gg = GLOBAL_ADJ.find(([re]) => re.test(a)); if (gg && sk && !up && !dn) { if (/^(fat|chubby|plump|round)/.test(a)) bump(bp.p, sk + 'T', 1.4); } }
      if (tk === 'body' || tk === 'belly') for (const a of pendAdj) { if (/^(fat|chubby|plump|round|big|large|huge|wide|thick|stocky)$/.test(a)) bump(bp.p, 'bulk', 1.3); if (/^(thin|skinny|slim|small|narrow)$/.test(a)) bump(bp.p, 'bulk', .75); if (/^(long)$/.test(a)) bump(bp.p, 'len', 1.3); }
      if (cnt && ['heads', 'legs', 'arms', 'eyes', 'wings', 'horns', 'ears', 'spikes', 'wheels', 'tusks', 'fins', 'floors', 'towers', 'antenna', 'props', 'blades'].includes(tk)) bp.t[tk] = clamp(cnt, 0, tk === 'spikes' ? 30 : 12);
      pendNum = 0; pendAdj = []; continue;
    }
    const exactEnt = LEX.has(w) || LEX.has(stem(w));
    if (ent && !exactEnt && tok[i + 1] && (LEX.has(tok[i + 1]) || LEX.has(stem(tok[i + 1])))) continue; /* a near-miss word right before a real one is just a describing word: "cruise ship" */
    if (ent) {
      const cnt = pendNum || 1; const adj = globalPend.concat(pendAdj); pendNum = 0; pendAdj = []; globalPend = [];
      if (!bp.subject) { addSubject(ent, adj, cnt); last = bp.subject; }
      else if (ACC.has(w) && connector !== 'and') { bp.acc.push({ ...ACC.get(w), name: w, cnt, adj }); }
      else if (/^(platform|base|stand|plinth|pedestal)$/.test(w)) { bp.base = true; }
      else if ((
        connector === 'and' ||
        (exactEnt && ['with', 'on', 'under', ...Object.keys(RELATION_WORDS)].includes(connector)) ||
        // Treat two adjacent recognized nouns as a requested scene composition.
        // This lets the generator combine catalog concepts instead of silently
        // discarding the second object (for example, "wizard dragon").
        (connector === '' && last && last.word && exactEnt)
      )) {
        if (connector === 'under') bp.relation = 'under';
        else if (RELATION_WORDS[connector]) bp.relation = RELATION_WORDS[connector];
        else if (connector === '' || connector === 'with' || connector === 'beside' || connector === 'alongside') bp.relation = bp.relation || 'with';
        else if (connector === 'on') bp.relation = bp.relation || 'on';
        addSubject(ent, adj, cnt);
      }
      else notes.push(`I left out "${w}".`);
      connector = ''; continue;
    }
    if (accE) { bp.acc.push({ ...accE, name: w, cnt: pendNum || 1, adj: pendAdj.slice() }); pendNum = 0; pendAdj = []; continue; }
    if (/^(platform|base|stand|plinth|pedestal|skateboard|surfboard)$/.test(w)) { bp.base = true; continue; }
    if (/^(on|and|or)$/.test(w) || w.length < 3) continue;
    bp.unknown.push(w);
  }
  // Preserve explicit anatomical placement for accessories. The builder uses these
  // anchors instead of defaulting every handheld item to the palm.
  const placementMatch = featureSource.match(/\b(?:on|onto|attached to|fastened to|mounted on|across)\s+(?:(?:the|his|her|its)\s+)?(upper back|back|chest|front|left side|right side|side|head|left leg|right leg|leg|mouth)\b/);
  if (placementMatch) {
    const place = placementMatch[1].replace(/\s+/g, '');
    const position = place === 'upperback' || place === 'back' ? 'back'
      : place === 'chest' || place === 'front' ? 'front'
      : place === 'leftside' ? 'leftside' : place === 'rightside' ? 'rightside' : place === 'side' ? 'side'
      : place.includes('leg') ? 'leg'
      : place === 'mouth' ? 'mouth' : 'head';
    for (const accessory of bp.acc) accessory.position = position;
  }
  const layerMatch = featureSource.match(/\b(?:over|on top of|on the outside of)\s+(?:(?:the|his|her|its)\s+)?(cape|backpack|scarf)\b/);
  if (layerMatch) {
    const target = layerMatch[1];
    for (const accessory of bp.acc) {
      if (accessory.kind !== (target === 'backpack' ? 'pack' : target)) {
        accessory.layerOver = target;
        accessory.position = target === 'scarf' ? 'neck' : 'back';
      }
    }
  }
  // Distinguish the requested hand and route it to the matching anatomical anchor.
  const handMatch = featureSource.match(/\b(?:in|with|held in|holding in|gripped in)\s+(?:(?:the|his|her|its)\s+)?(left|right)\s+hand\b/);
  if (handMatch) {
    const handSide = handMatch[1];
    for (const accessory of bp.acc) {
      if (['hand', 'hand2'].includes(accessory.at)) {
        accessory.handSide = handSide;
        accessory.at = handSide === 'left' ? 'hand2' : 'hand';
      }
    }
  }
  /* In "A on top of B", B is the support and A is placed on its upper surface. */
  if (bp.relation === 'on' && bp.subjects.length >= 2) {
    const top = bp.subjects[0], support = bp.subjects[1];
    bp.subjects = [support, top, ...bp.subjects.slice(2)];
    bp.subject = support;
    bp.arch = support.arch;
    bp.preset = { ...support.preset };
  }
  /* "A under B" is a small scene: B is the main/background subject and A sits in front of it. */
  if (bp.relation === 'under' && bp.subjects.length >= 2) {
    const foreground = bp.subjects[0], background = bp.subjects[1];
    bp.subjects = [background, foreground, ...bp.subjects.slice(2)];
    bp.subject = background;
    bp.arch = background.arch;
    bp.preset = { ...background.preset };
  }
  /* In "rider riding a mount", the second noun is the animal/object being ridden;
     build it as the ground-contacting subject and place the rider on its back. */
  if (bp.relation === 'riding' && bp.subjects.length === 2) {
    const rider = bp.subjects[0], mount = bp.subjects[1];
    bp.subjects = [mount, rider];
    bp.subject = mount;
    bp.arch = mount.arch;
    bp.preset = { ...mount.preset };
  }
  /* global adjectives apply to the subject */
  const allAdj = []; for (const s of bp.subjects.slice(0, 1)) for (const a of s.adj) allAdj.push(a);
  for (const a of allAdj) { const g = GLOBAL_ADJ.find(([re]) => re.test(a)); if (g) for (const [k, v] of Object.entries(g[1])) bump(bp.p, k, v); }
  for (const s of bp.subjects.slice(0, 1)) for (const a of s.adj) if (SIZE_UP.test(a) && !GLOBAL_ADJ.find(([re]) => re.test(a))) bp.size = 'big'; else if (SIZE_DOWN.test(a)) bp.size = 'small';
  for (const m of raw.matchAll(/\b(?:no|without|minus)\s+(?:a\s+|any\s+)?([a-z]+)/g)) { const k = traitKey(m[1]); if (k && !['base'].includes(k)) bp.t[k] = 'none'; }
  if (NOBASE.test(raw)) bp.base = false; else if (WANTBASE.test(raw)) bp.base = true;
  /* the owner's saved corrections can pin the body plan and proportions */
  for (const L of applied.slice(0, 2)) {
    if (L.arch && L.arch !== 'auto') { bp.arch = L.arch; if (!bp.subject) bp.subject = { name: L.phrase, arch: L.arch, preset: {} }; }
    for (const [k, v] of Object.entries(L.traits || {})) bp.t[k] = v;
    for (const [k, v] of Object.entries(L.p || {})) bp.p[k] = (bp.p[k] || 1) * (+v || 1);
    notes.push(`Used the owner's correction for "${L.phrase}".`);
  }
  if (!bp.subject) {
    /* An unknown noun must not silently become a human or animal. Keep it as a
       neutral placeholder; a saved owner lesson can give it a real body plan. */
    bp.arch = 'generic'; bp.subject = { name: bp.unknown[0] || 'unknown object', arch: 'generic', preset: {} }; bp.preset = {};
    if (bp.unknown.length) notes.push(`I don't recognize "${bp.unknown[0]}" yet, so I made a neutral placeholder instead of guessing it is a person. The owner can teach me what it should look like.`);
    else notes.push('I could not identify the main object, so I made a neutral placeholder instead of guessing it is a person.');
  }
  return { bp, applied, notes };
}


/* ---------------- building the model ---------------- */
const ARCH = () => { const A = require('./scratch-build'), B = require('./scratch-build2'); return { quad: A.quad, upright: A.upright, bird: A.bird, fish: A.fish, serpent: A.serpent, snail: A.snail, insect: A.insect, ghost: A.ghost, snowman: A.snowman, vehicle: B.vehicle, craft: B.craft, vessel: B.vessel, building: B.building, vessel2: B.container, furniture: B.furniture, plant: B.plant, food: B.food, object: B.object, tag: B.tag, shape: B.shape, generic: B.generic }; };
const PROP_KEYS = ['len', 'hgt', 'bulk', 'leg', 'head', 'neck', 'tail', 'ear', 'wing', 'horn', 'arm', 'snout', 'eye', 'trunk', 'beak', 'dorsal', 'wheel', 'abdomen', 'legT'];
function moved(part, dx, dz) { const q = part.slice(); if (q[0] === 'k') { q[1] += dx; q[3] += dz; q[4] += dx; q[6] += dz; } else if (q[0] === 'w') { for (const i of [1, 4, 7]) q[i] += dx; for (const i of [3, 6, 9]) q[i] += dz; } else { q[1] += dx; q[3] += dz; } return q; }
function boxOf(p) { const t = p[0]; if (t === 'k') { const r = Math.max(p[7], p[8]); return [Math.min(p[1], p[4]) - r, Math.min(p[2], p[5]) - r, Math.min(p[3], p[6]) - r, Math.max(p[1], p[4]) + r, Math.max(p[2], p[5]) + r, Math.max(p[3], p[6]) + r]; } if (t === 'w') { const xs = [p[1], p[4], p[7]], ys = [p[2], p[5], p[8]], zs = [p[3], p[6], p[9]]; return [Math.min(...xs), Math.min(...ys), Math.min(...zs), Math.max(...xs), Math.max(...ys), Math.max(...zs)]; } const [, x, y, z, a, b, c] = p; const e = t === 's' ? [a, b, c] : t === 'b' ? [a / 2, b / 2, c / 2] : [a, b / 2, a]; return [x - e[0], y - e[1], z - e[2], x + e[0], y + e[1], z + e[2]]; }
function placeScaled(part, scale, dx, dy, dz, mirrorX = false, mirrorCenterX = 0, mirrorZ = false, mirrorCenterZ = 0) {
  const q = part.slice();
  const tx = (x) => (mirrorX ? 2 * mirrorCenterX - x : x) * scale + dx;
  const tz = (z) => (mirrorZ ? 2 * mirrorCenterZ - z : z) * scale + dz;
  if (q[0] === 'k') {
    for (const i of [1, 4]) q[i] = tx(q[i]);
    for (const i of [2, 5]) q[i] = q[i] * scale + dy;
    for (const i of [3, 6]) q[i] = tz(q[i]);
    q[7] *= scale; q[8] *= scale;
  } else if (q[0] === 'w') {
    for (const i of [1, 4, 7]) q[i] = tx(q[i]);
    for (const i of [2, 5, 8]) q[i] = q[i] * scale + dy;
    for (const i of [3, 6, 9]) q[i] = tz(q[i]);
    q[10] *= scale;
  } else {
    q[1] = tx(q[1]); q[2] = q[2] * scale + dy; q[3] = tz(q[3]);
    for (let i = 4; i < q.length; i++) q[i] *= scale;
  }
  return q;
}
function flattenArticulated(parts, targetHeight = 15) {
  const source = boundsOfParts(parts);
  const height = Math.max(0.001, source[4] - source[1]);
  const scaleY = targetHeight / height;
  const flat = parts.map((part) => {
    const q = part.slice();
    const y = (v) => (v - source[1]) * scaleY + 1;
    if (q[0] === 'k') {
      q[2] = y(q[2]); q[5] = y(q[5]);
      // Capsules use the larger radius on every axis in the mesh bounds.
      // Scale both radii vertically or a long limb keeps its original thickness
      // and silently breaks the 15 mm articulated profile.
      q[7] *= scaleY; q[8] *= scaleY;
    } else if (q[0] === 'w') {
      for (const i of [2, 5, 8]) q[i] = y(q[i]);
      q[10] = Math.max(0.8, q[10] * Math.min(1, scaleY));
    } else {
      q[2] = y(q[2]);
      q[5] *= scaleY;
    }
    return q;
  });
  // Capsule bounds use the larger of their two radii on every axis. A
  // second measured correction keeps those parts from exceeding the requested
  // print height after the first flattening pass.
  const measured = boundsOfParts(flat);
  const measuredHeight = Math.max(0.001, measured[4] - measured[1]);
  const correction = targetHeight / measuredHeight;
  return flat.map((part) => {
    const q = part.slice();
    const y = (v) => (v - measured[1]) * correction + 1;
    if (q[0] === 'k') {
      q[2] = y(q[2]); q[5] = y(q[5]);
      q[7] *= correction; q[8] *= correction;
    } else if (q[0] === 'w') {
      for (const i of [2, 5, 8]) q[i] = y(q[i]);
      q[10] = Math.max(0.8, q[10] * correction);
    } else {
      q[2] = y(q[2]);
      q[5] *= correction;
    }
    return q;
  });
}

function boundsOfParts(parts) {
  const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const p of parts) { const q = boxOf(p); for (let i = 0; i < 3; i++) { b[i] = Math.min(b[i], q[i]); b[i + 3] = Math.max(b[i + 3], q[i + 3]); } }
  return b.every(Number.isFinite) ? b : [-1, 0, -1, 1, 2, 1];
}

function buildOne(bp, subj) {
  const A = ARCH(); const arch = subj.arch; const PRE = { ...(subj.preset || {}) }; const T = bp.t;
  const o = require('./scratch-build').makeCtx(!!(bp.flags.boxy || PRE.boxy));
  const NK = { earsN: 'ears', hornsN: 'horns' };
  const cnt = (k, d) => { const t = T[NK[k] || k]; if (t === 'none') return 0; if (typeof t === 'number') return t; if (NK[k]) return d; const p = PRE[k]; return typeof p === 'number' ? p : d; };
  const DEFS = { ears: 'pointy', horns: 'long', tail: 'long' };
  const str = (k, d) => { const t = T[k]; if (t === 'none') return 'none'; if (typeof t === 'string') return t; if (typeof PRE[k] === 'string') return PRE[k]; if (t) return DEFS[k] || d; return typeof d === 'string' && k === 'tail' ? 'none' : (k === 'ears' || k === 'horns' || k === 'tail') ? 'none' : d; };
  const pr = (k) => (typeof PRE[k] === 'number' ? PRE[k] : 1) * (bp.p[k] || 1);
  const M = { T, PRE, cnt, str, pr };
  if ((bp.flags.wings || bp.flags.flying) && !T.wings) T.wings = 2; if (bp.flags.horns && !T.horns) T.horns = 'small'; if (bp.flags.spiky && !T.spikes) T.spikes = 8;
  (bp.subject && bp.subject.word ? null : null);
  const fn = A[arch] || A.generic; const sbp = { ...bp, subject: subj, acc: bp.acc.slice(), ridingRole: bp.relation === 'riding' && subj.word === bp.subjects[1]?.word, fightingRole: bp.relation === 'fighting' };
  fn(o, sbp, M);
  return { o, acc: sbp.acc, M };
}

function generate(text, lessons = []) {
  const { bp, applied, notes } = understand(text, lessons); bp.raw = String(text || '').toLowerCase();
  const subs = bp.subjects.length ? bp.subjects : [bp.subject];
  if (bp.subject && bp.subject.arch !== bp.arch) subs[0] = { ...subs[0], arch: bp.arch };
  const built = []; let accDone = false;
  subs.forEach((sj, i) => {
    const b2 = i === 0 ? bp : { ...bp, t: {}, p: {}, flags: {}, acc: [], raw: '' };
    const r = buildOne(b2, { ...sj, preset: i === 0 ? { ...sj.preset, ...bp.preset } : sj.preset }); built.push(r);
  });
  /* accessories and explicitly requested defining details belong to the first subject */
  const first = built[0]; const accNotes = [];
  const featureNotes = [];
  const A0 = first.o.A || {};
  const featureHead = A0.head || A0.headTop || [0, A0.top || 30, 0];
  const featureHr = A0.hr || 7;
  // Add requested defining geometry to the mesh; do not merely echo it in text.
  if (bp.features.scar && A0.head) {
    const x = featureHead[0] + featureHr * 1.0, y = featureHead[1] + featureHr * .28;
    first.o.k([x, y - 1.7, -featureHr * .22], [x + .35, y + featureHr * .22, featureHr * .2], .85, .45);
    featureNotes.push('forehead scar');
  }
  if (bp.features.tongue && A0.mouth) {
    const m = A0.mouth, start = [m[0] - 1.2, m[1] - 1, m[2] || 0];
    const mid = [m[0] + 3.5, m[1] - 2.2, m[2] || 0];
    const tip = [m[0] + 8.2, m[1] - 1.4, m[2] || 0];
    first.o.chain([[...start, 1.15], [...mid, .95], [...tip, .72]]);
    if (bp.features.forkedTongue) {
      first.o.k(tip, [tip[0] + 3.1, tip[1] + 1.4, tip[2] + 2.1], .65, .25);
      first.o.k(tip, [tip[0] + 3.1, tip[1] + 1.4, tip[2] - 2.1], .65, .25);
    }
    featureNotes.push(bp.features.forkedTongue ? 'forked tongue' : 'visible tongue');
  }
  if (bp.features.spiral && bp.acc.some(a => a.kind === 'wand')) {
    const hand = A0.hand || [0, 10, 10], x = hand[0], y0 = hand[1] + 3, z = hand[2] || 0;
    const turns = 3.5, steps = 42, radius = 2.15;
    let previous = null;
    for (let j = 0; j <= steps; j++) {
      const f = j / steps, angle = f * turns * Math.PI * 2;
      const point = [x + Math.cos(angle) * radius, y0 + f * 22, z + Math.sin(angle) * radius];
      if (previous) first.o.k(previous, point, .72, .42);
      previous = point;
    }
    featureNotes.push('raised spiral wand detail');
  }
  if (bp.features.grip && bp.acc.some(a => a.kind === 'wand')) {
    const hand = A0.hand || [0, 10, 10], x = hand[0], z = hand[2] || 0;
    for (const dy of [2.5, 5.2, 7.9]) first.o.ring(x, hand[1] + dy, z, 1.9, .72, 8, 'xz', .72);
    featureNotes.push('textured wand grip');
  }
  let headAccessoryIndex = 0, handAccessoryIndex = 0;
  for (let i = 0; i < first.acc.length; i++) {
    const a = first.acc[i];
    const headSlot = ['hat', 'crown', 'helmet', 'hood', 'glasses', 'bow'].includes(a.kind) ? headAccessoryIndex++ : -1;
    const handSlot = ['sword', 'staff', 'wand', 'book', 'axe', 'hammer', 'umbrella', 'flag', 'balloon', 'flower', 'heart', 'star', 'guitar', 'mug', 'shield', 'bone', 'held'].includes(a.kind) ? handAccessoryIndex++ : -1;
    try { require('./scratch-build2').accessory(first.o, bp, { ...a, headSlot, handSlot }, i); accNotes.push(a.kind); }
    catch (error) { notes.push(`Could not build accessory "${a.name || a.kind}": ${error.message}`); }
  }
  const hasCape = first.acc.some((item) => item.kind === 'cape');
  if (bp.features.capeOnBack && hasCape) featureNotes.push('cape anchored across the upper back behind the shoulders, clear of the tail');
  if (bp.features.lightningBolt && hasCape) featureNotes.push('raised lightning bolt emblem attached to the cape surface');
  else if (bp.features.lightningBolt) notes.push('I recognized the lightning bolt, but it was not attached because no cape was requested.');

  /* Multiple subjects normally stand side by side. For "A under B", B is
     built first and A is placed in front of its lower section as one scene. */
  const underLayout = bp.relation === 'under' && built.length === 2;
  const onLayout = bp.relation === 'on' && built.length === 2;
  const holdingLayout = bp.relation === 'holding' && built.length > 1;
  const eatingLayout = bp.relation === 'eating' && built.length > 1;
  const ridingLayout = bp.relation === 'riding' && built.length > 1;
  const fightingLayout = bp.relation === 'fighting' && built.length >= 2;
  const facingLayout = bp.relation === 'facing' && built.length >= 2;
  const chasingLayout = bp.relation === 'chasing' && built.length >= 2;
  const faceToFaceLayout = fightingLayout || facingLayout;
  const fightSpacing = faceToFaceLayout ? Math.max(24, ...built.map((item) => { const b = boundsOfParts(item.o.P); return b[3] - b[0]; })) + 8 : 0;
  const interactionScales = [];
  let parts = [], cuts = [], radius = 0, needsBase = false, zoff = 0; const gap = 7;
  built.forEach((r, i) => {
    let shiftX = 0, shiftZ = 0, transform = null;
    if (faceToFaceLayout) {
      const sourceBounds = boundsOfParts(r.o.P);
      const centerX = (sourceBounds[0] + sourceBounds[3]) / 2;
      const targetCenterX = (i - (built.length - 1) / 2) * fightSpacing;
      const scale = 1;
      const dx = targetCenterX - centerX * scale;
      const dy = -sourceBounds[1] * scale;
      const centerZ = (sourceBounds[2] + sourceBounds[5]) / 2;
      const dz = -centerZ * scale;
      /* Spread every opponent into its own lane. Alternating turns face
         participants toward the centre without overlapping a third or fourth
         participant on the same right-hand position. */
      const turn = i % 2 === 1;
      transform = (part) => placeScaled(part, scale, dx, dy, dz, turn, centerX, turn, centerZ);
      interactionScales[i] = scale;
    } else if (chasingLayout) {
      const sourceBounds = boundsOfParts(r.o.P);
      const centerX = (sourceBounds[0] + sourceBounds[3]) / 2;
      const targetCenterX = (i - (built.length - 1) / 2) * (Math.max(24, ...built.map((item) => {
        const b = boundsOfParts(item.o.P); return b[3] - b[0];
      })) + 8);
      const dx = targetCenterX - centerX;
      const dy = -sourceBounds[1];
      const centerZ = (sourceBounds[2] + sourceBounds[5]) / 2;
      const dz = -centerZ;
      transform = (part) => placeScaled(part, 1, dx, dy, dz);
      interactionScales[i] = 1;
    } else if (onLayout && i > 0) {
      const support = boundsOfParts(built[0].o.P);
      const source = boundsOfParts(r.o.P);
      const supportWidth = Math.max(1, support[3] - support[0]);
      const supportDepth = Math.max(1, support[5] - support[2]);
      const sourceWidth = Math.max(1, source[3] - source[0]);
      const sourceDepth = Math.max(1, source[5] - source[2]);
      const sourceHeight = Math.max(1, source[4] - source[1]);
      const scale = Math.max(.35, Math.min(1, supportWidth * .72 / sourceWidth, supportDepth * .72 / sourceDepth));
      const target = [
        (support[0] + support[3]) / 2,
        support[4] + sourceHeight * scale / 2,
        (support[2] + support[5]) / 2
      ];
      transform = (part) => placeScaled(part, scale,
        target[0] - ((source[0] + source[3]) / 2) * scale,
        target[1] - ((source[1] + source[4]) / 2) * scale,
        target[2] - ((source[2] + source[5]) / 2) * scale);
      interactionScales[i] = scale;
    } else if (holdingLayout && i > 0) {
      const main = built[0].o.A || {};
      const fallback = [main.front || 8, main.torsoY || 26, main.side || 8];
      const anchor = (i === 1 ? main.hand : main.hand2) || main.hand || fallback;
      const sourceBounds = boundsOfParts(r.o.P);
      const center = [(sourceBounds[0] + sourceBounds[3]) / 2, (sourceBounds[1] + sourceBounds[4]) / 2, (sourceBounds[2] + sourceBounds[5]) / 2];
      const animal = ['quad', 'bird', 'fish', 'insect', 'serpent'].includes(bp.subjects[i]?.arch);
      const sizeWords = (bp.subjects[i]?.adj || []).join(' ').toLowerCase();
      const sizeFactor = /\b(tiny|small|little|miniature)\b/.test(sizeWords) ? .9 : /\b(huge|giant|large|big)\b/.test(sizeWords) ? 1.1 : 1;
      const scale = Math.max(.32, Math.min(.52, (animal ? .48 : .5) * sizeFactor));
      const extra = i > 2 ? i - 2 : 0;
      const target = [anchor[0] + 3 + extra * 10, anchor[1] + 4.5 + (extra % 2) * 3, anchor[2] + (anchor[2] >= 0 ? 3 : -3) + extra * 5];
      transform = (part) => placeScaled(part, scale, target[0] - center[0] * scale, target[1] - center[1] * scale, target[2] - center[2] * scale);
      interactionScales[i] = scale;
    } else if (eatingLayout && i > 0) {
      const main = built[0].o.A || {};
      const head = main.head || [main.front || 8, main.top || 30, 0];
      const hr = main.hr || 7;
      const mouth = main.mouth || [head[0] + hr * 1.1, head[1] - hr * .25, head[2] || 0];
      const sourceBounds = boundsOfParts(r.o.P);
      const center = [(sourceBounds[0] + sourceBounds[3]) / 2, (sourceBounds[1] + sourceBounds[4]) / 2, (sourceBounds[2] + sourceBounds[5]) / 2];
      const scale = .28;
      /* Place food by its surface radius at the mouth, not by its centre.
         This creates a small bite/contact point without burying the food in the head. */
      const foodHalfX = (sourceBounds[3] - sourceBounds[0]) * .5 * scale;
      const mouthDirection = main.mouthDirection || 1;
      const target = [mouth[0] + mouthDirection * (foodHalfX - 3.5), mouth[1], (mouth[2] || 0) + (i - 1) * Math.max(5, hr * .85)];
      transform = (part) => placeScaled(part, scale, target[0] - center[0] * scale, target[1] - center[1] * scale, target[2] - center[2] * scale);
      interactionScales[i] = scale;
    } else if (ridingLayout && i > 0) {
      const main = built[0].o.A || {};
      const back = main.back || [main.backX || -10, main.torsoY || 24, 0];
      const sourceBounds = boundsOfParts(r.o.P);
      const center = [(sourceBounds[0] + sourceBounds[3]) / 2, (sourceBounds[1] + sourceBounds[4]) / 2, (sourceBounds[2] + sourceBounds[5]) / 2];
      const scale = .68;
      const seat = r.o.A?.seat || center;
      /* Leave the rider's feet on the mount's back while keeping the torso and
         head well above its silhouette; a tiny rider gets hidden by the mount. */
      const riderLane = i - 1;
      const target = [back[0] - 6 + (riderLane % 2) * 3, back[1] + 5.5, (back[2] || 0) + riderLane * 8];
      transform = (part) => placeScaled(part, scale, target[0] - seat[0] * scale, target[1] - seat[1] * scale, target[2] - seat[2] * scale);
      interactionScales[i] = scale;
    } else if ((holdingLayout || eatingLayout || ridingLayout) && i === 0) {
      /* The primary subject remains at its authored scale and origin. Record
         that scale too, so every subject in an interaction has a complete,
         index-aligned interactionScales entry. */
      interactionScales[i] = 1;
      shiftX = 0; shiftZ = 0;
    } else if (underLayout) {
      if (i === 1) shiftX = Math.max(12, Math.min(20, (built[0].o.A?.radius || 18) * .62));
    } else {
      let lo = 1e9, hi = -1e9;
      for (const p of r.o.P) { const b = boxOf(p); lo = Math.min(lo, b[2]); hi = Math.max(hi, b[5]); }
      const w = hi - lo; shiftZ = built.length > 1 ? zoff - lo : 0; zoff += w + gap;
    }
    for (const p of r.o.P) parts.push(transform ? transform(p) : (shiftX || shiftZ ? moved(p, shiftX, shiftZ) : p));
    for (const c of r.o.C) cuts.push(transform ? transform(c) : (shiftX || shiftZ ? moved(c, shiftX, shiftZ) : c));
    radius = Math.max(radius, r.o.A.radius || 0); needsBase = needsBase || (!!r.o.A.needsBase && !bp.flags.flying);
  });
  if (built.length > 1 && !underLayout && !onLayout && !holdingLayout && !eatingLayout && !ridingLayout && !fightingLayout && !facingLayout && !chasingLayout) {
    let lo = 1e9, hi = -1e9;
    for (const p of parts) { const b = boxOf(p); lo = Math.min(lo, b[2]); hi = Math.max(hi, b[5]); }
    const dz = -(lo + hi) / 2;
    parts = parts.map((p) => moved(p, 0, dz)); cuts = cuts.map((p) => moved(p, 0, dz));
  }
  const wantBase = !bp.flags.articulated && !bp.flags.flying && (bp.base === true || (bp.base !== false && needsBase && !(built[0].o.A.flat)));
  if (wantBase) { let mx = 0, mz = 0; for (const p of parts) { const b = boxOf(p); mx = Math.max(mx, Math.abs(b[0]), Math.abs(b[3])); mz = Math.max(mz, Math.abs(b[2]), Math.abs(b[5])); } const R = Math.max(10, Math.min(radius || 14, Math.max(mx, mz) * 1.02) + 2); parts.push(built.length > 1 ? ['b', 0, 2.5, 0, mx * 2 + 4, 5, mz * 2 + 4] : ['c', 0, 1.2, 0, Math.max(R, Math.min(mx, mz)), 2.4]); }
  if (bp.flags.articulated) {
    parts = flattenArticulated(parts, 15);
    cuts = flattenArticulated(cuts, 15);
    notes.push('Articulated / flexi style: kept the recognizable outline flat and set the vertical print height to 15 mm.');
  }
  /* keep it printable and light: round, drop nothing but cap the count, and put a plain solid first (the scale reference) */
  parts = parts.map((p) => p.map((v, i) => (i === 0 ? v : +(+v).toFixed(2)))); cuts = cuts.map((p) => p.map((v, i) => (i === 0 ? v : +(+v).toFixed(2))));
  if (!parts.some((p) => ['s', 'b', 'c', 'n'].includes(p[0]))) { const k = parts[0]; parts.unshift(k && k[0] === 'k' ? ['s', k[1], k[2], k[3], k[7], k[7], k[7]] : ['s', 0, 4, 0, 4, 4, 4]); }
  const mainIdx = parts.findIndex((p) => ['s', 'b', 'c', 'n'].includes(p[0]) && p[4] > 0); if (mainIdx > 0) { const [m] = parts.splice(mainIdx, 1); parts.unshift(m); }
  /* a plain-words account of what was built (shown to the visitor and the owner) */
  const T = bp.t, bits = []; const nm = bp.subjects.map((s) => s.word || s.name).join(' + ') || (bp.subject && bp.subject.name) || 'figure';
  const PL = { quad: 'a four-legged animal body', upright: 'a standing figure', bird: 'a bird', fish: 'a fish', serpent: 'a snake-like body', snail: 'a snail', insect: 'a many-legged bug', ghost: 'a ghost', snowman: 'a stacked snowman', vehicle: 'a vehicle', craft: 'an aircraft or spacecraft', vessel: 'a boat', building: 'a building', vessel2: 'a hollow container (lathe-turned)', furniture: 'a piece of furniture', plant: 'a plant', food: 'a food shape', object: 'an object', tag: 'a flat tag', shape: 'a geometric shape', generic: 'a general figure' };
  bits.push(`Body plan: ${PL[bp.arch] || bp.arch} for "${nm}"`);
  const traits = []; for (const [k, v] of Object.entries(T)) if (v && v !== 'none' && !['base'].includes(k)) traits.push(typeof v === 'number' && v > 1 ? `${k} ×${v}` : k); if (traits.length) bits.push('Parts from your words: ' + traits.join(', '));
  const pp = Object.entries(bp.p).filter(([, v]) => Math.abs(v - 1) > .05).map(([k, v]) => `${k} ${v > 1 ? '↑' : '↓'}`); if (pp.length) bits.push('Proportions: ' + pp.join(', '));
  if (accNotes.length) bits.push('Accessories: ' + accNotes.join(', '));
  if (bp.relation === 'holding' && bp.subjects.length > 1) bits.push('Scene layout: ' + bp.subjects.slice(1).map((s) => s.word || s.name).join(' and ') + ' placed in the figure’s hand');
  if (eatingLayout) bits.push('Scene layout: ' + (bp.subjects[0]?.word || bp.subjects[0]?.name) + ' with ' + (bp.subjects[1]?.word || bp.subjects[1]?.name) + ' positioned at the mouth');
  if (ridingLayout) bits.push('Scene layout: ' + (bp.subjects[1]?.word || bp.subjects[1]?.name) + ' positioned riding on ' + (bp.subjects[0]?.word || bp.subjects[0]?.name));
  if (onLayout) bits.push('Scene layout: ' + (bp.subjects[1]?.word || bp.subjects[1]?.name) + ' placed on top of ' + (bp.subjects[0]?.word || bp.subjects[0]?.name));
  if (fightingLayout) bits.push('Scene layout: ' + (bp.subjects[0]?.word || bp.subjects[0]?.name) + ' and ' + (bp.subjects[1]?.word || bp.subjects[1]?.name) + ' facing each other');
  if (facingLayout) bits.push('Scene layout: ' + bp.subjects.map((subject) => subject.word || subject.name).join(' and ') + ' facing each other');
  if (chasingLayout) bits.push('Scene layout: ' + (bp.subjects[0]?.word || bp.subjects[0]?.name) + ' chasing ' + (bp.subjects[1]?.word || bp.subjects[1]?.name));
  if (wantBase) bits.push('Added a flat base so it stands and prints well');
  if (bp.flags.articulated) bits.push('Articulated flexi style: a flat, 2D-like silhouette with 15 mm vertical print height (not a tall upright sculpture)');
  return { parts, cuts, arch: bp.arch, subject: nm, known: bp.unknown.length === 0, unknown: bp.unknown, notes: notes.concat(applied.length ? [] : []), how: bits, applied: applied.map((l) => l.id), blueprint: { arch: bp.arch, relation: bp.relation, subject: bp.subject && (bp.subject.word || bp.subject.name) || nm, subjects: bp.subjects.map((s) => s.word || s.name), subjectProfiles: subs.map((s) => ({ word: s.word || s.name || '', arch: s.arch || bp.arch, species: s.species || null, kind: s.preset && s.preset.kind || null })), interactionScales, traits: T, p: bp.p, flags: bp.flags, acc: bp.acc.map((a) => a.kind), accPositions: bp.acc.map((a) => a.position || a.at || 'default'), accPlacements: bp.acc.map((a) => ({ kind: a.kind, at: a.at || null, handSide: a.handSide || null, position: a.position || null, layerOver: a.layerOver || null })), features: bp.features, builtFeatures: featureNotes } };
}

module.exports = { understand, generate, LEX, ACC, lookup, clamp, stem, catalogCount: MODEL_CATALOG.count };
