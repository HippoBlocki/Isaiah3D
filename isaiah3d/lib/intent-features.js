'use strict';
const STOP = new Set('a an the is are was were be been being i me my we our you your it its this that these those to of for from in on at by with and or but can could would should will do does did have has had how what when where why who which please'.split(' '));
function tokenize(value) {
  const words = String(value || '').toLowerCase().normalize('NFKC').match(/[a-z0-9]+/g) || [];
  const kept = words.filter(w => w.length > 1 && !STOP.has(w));
  const features = [...kept];
  for (let i = 0; i < kept.length - 1; i++) features.push(kept[i] + '_' + kept[i + 1]);
  return features;
}
module.exports = { tokenize };
