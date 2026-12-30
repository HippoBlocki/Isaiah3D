'use strict';
// Train a small multinomial Naive Bayes intent classifier using only the training split.
// No external services or runtime dependencies are required.
const fs = require('node:fs');
const path = require('node:path');
const DATA = path.join(__dirname, '../data/intent-training.json');
const OUT = path.join(__dirname, '../lib/intent-model.json');
const STOP = new Set('a an the is are was were be been being i me my we our you your it its this that these those to of for from in on at by with and or but can could would should will do does did have has had how what when where why who which please'.split(' '));
function tokenize(value) {
  const words = String(value || '').toLowerCase().normalize('NFKC').match(/[a-z0-9]+/g) || [];
  const kept = words.filter(w => w.length > 1 && !STOP.has(w));
  const features = [...kept];
  for (let i = 0; i < kept.length - 1; i++) features.push(kept[i] + '_' + kept[i + 1]);
  return features;
}
function train(examples) {
  const rows = examples.filter(x => x.split === 'train' && typeof x.text === 'string' && x.text.trim());
  if (rows.length < 24) throw new Error('Training data is too small; add at least 24 labeled examples.');
  const labels = [...new Set(rows.map(x => x.intent))].sort();
  const counts = Object.fromEntries(labels.map(label => [label, { documents: 0, features: {} }]));
  const vocabulary = new Set();
  for (const row of rows) {
    const bucket = counts[row.intent];
    if (!bucket) throw new Error('Unknown training label: ' + row.intent);
    bucket.documents++;
    for (const feature of tokenize(row.text)) {
      vocabulary.add(feature);
      bucket.features[feature] = (bucket.features[feature] || 0) + 1;
    }
  }
  return { format: 'isaiah3d-intent-nb-v1', trainedAt: new Date().toISOString(), trainingExamples: rows.length, labels, vocabularySize: vocabulary.size, alpha: 0.5, vocabulary: [...vocabulary].sort(), classes: counts };
}
if (require.main === module) {
  const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  const model = train(data.examples || []);
  fs.writeFileSync(OUT, JSON.stringify(model, null, 2) + '\n');
  process.stdout.write('Trained intent model: ' + model.trainingExamples + ' examples, ' + model.labels.length + ' intents, ' + model.vocabularySize + ' features.\n');
}
module.exports = { train, tokenize };
