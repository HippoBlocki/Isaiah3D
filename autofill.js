'use strict';
// "Fill in the rest" helpers: everything the owner should not have to type.
const core = require('./core');

const SHAPE_TEXT = {
  dragon: ['a dragon figure with wings, horns and a long tail', 'dragon fantasy creature desk figure'],
  animal: ['a friendly animal figure', 'animal pet figure gift'],
  robot: ['a boxy robot with little arms and an antenna', 'robot toy desk figure'],
  vase: ['a rounded decorative vase', 'vase decor home planter'],
  keychain: ['a keychain with a flat tag', 'keychain gift charm'],
  tower: ['a tower with a cone roof', 'castle tower tabletop decor'],
  car: ['a chunky toy car', 'car toy vehicle'],
  rocket: ['a rocket with four fins', 'rocket space toy'],
  boat: ['a classic cabin boat with a wheelhouse, portholes, rails and a flag', 'boat ship vessel nautical display'],
  stand: ['a sturdy stand', 'stand holder desk organizer'],
  figurine: ['a small figurine', 'figurine decor gift'],
};
const CAT_FOR_SHAPE = { dragon: /dragon|fantasy/i, animal: /animal|pet/i, robot: /toy|game/i, vase: /home|decor/i, keychain: /key|gift/i, tower: /home|decor/i, car: /toy|game/i, rocket: /toy|game/i, boat: /toy|game|home|decor/i, stand: /desk|office/i, figurine: /./ };

// Work out everything we can from just a name, size and material.
function autoComplete({ name, material = 'PLA', size_mm, detail = 'medium', description = '' }) {
  const shape = core.shapeFromText(name + ' ' + description);
  const e = core.estimate({ shape, size_mm: Number(size_mm) || 80, detail, material, quality: 'standard' });
  const [about, tags] = SHAPE_TEXT[shape];
  const cats = core.q.all('SELECT id,name FROM categories');
  const cat = cats.find((c) => CAT_FOR_SHAPE[shape].test(c.name)) || null;
  return {
    shape, material, size_mm: Number(size_mm) || 80, detail,
    filament_g: e.grams, weight_g: e.grams, print_min: e.minutes, dims: e.dims.join(' × ') + ' mm',
    description: description || `${name} is ${about}, printed to order in ${material}. Pick your color and print quality, then order as a guest and pay at pickup.`,
    tags: (name.toLowerCase() + ' ' + tags).slice(0, 200), category_id: cat ? cat.id : null,
    price_suggested_cents: core.calcPrice({ grams: e.grams, minutes: e.minutes }), parts: e.parts,
  };
}

// "I have blue PLA 800g, red petg half a spool, white 1kg"  ->  [{material,color,grams}]
const MATS = ['PLA', 'PETG', 'ABS', 'TPU', 'ASA'];
function parseFilamentText(text) {
  const out = []; const colors = Object.keys(core.COLOR_HEX).map((c) => c.toLowerCase());
  const extra = ['black', 'white', 'grey', 'gray', 'silver', 'gold', 'teal', 'clear', 'transparent', 'brown', 'beige', 'navy', 'lime', 'cyan', 'magenta', 'rainbow'];
  for (const raw of String(text || '').split(/[\n;,]|\band\b/i)) {
    const t = raw.toLowerCase().trim(); if (!t) continue;
    const color = [...colors, ...extra].find((c) => new RegExp(`\\b${c}\\b`).test(t)); if (!color) continue;
    const mat = (MATS.find((m) => new RegExp(`\\b${m.toLowerCase()}\\b`).test(t)) || 'PLA');
    let g = 1000;
    const kg = t.match(/(\d+(?:\.\d+)?)\s*kg/), gm = t.match(/(\d+(?:\.\d+)?)\s*g(?:rams?)?\b/);
    if (kg) g = +kg[1] * 1000; else if (gm) g = +gm[1];
    else if (/half|1\/2/.test(t)) g = 500; else if (/quarter|1\/4/.test(t)) g = 250; else if (/almost (empty|out)|nearly (empty|out)|low/.test(t)) g = 100; else if (/\b(\d+)\s*(spools?|rolls?)/.test(t)) g = 1000 * +t.match(/(\d+)\s*(spools?|rolls?)/)[1];
    const name = color === 'gray' ? 'Grey' : color === 'transparent' ? 'Clear' : color[0].toUpperCase() + color.slice(1);
    out.push({ material: mat, color: name, grams: Math.max(0, Math.min(10000, Math.round(g))) });
  }
  return out;
}

module.exports = { autoComplete, parseFilamentText };
