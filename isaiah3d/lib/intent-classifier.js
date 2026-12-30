'use strict';
// Lightweight offline inference for the trained model. This classifier is not a generative LLM.
const model = require('./intent-model.json');
const { tokenize } = require('../scripts/train-intent-model');
const vocabulary = new Set(model.vocabulary || []);
function classifyIntent(input) {
  const features = tokenize(input).filter(feature => vocabulary.has(feature));
  if (!features.length || !model.labels?.length) return { intent: 'unclear', confidence: 0, margin: 0, trainedExamples: model.trainingExamples || 0 };
  const totalDocs = model.labels.reduce((sum, label) => sum + model.classes[label].documents, 0);
  const vocabSize = Math.max(1, model.vocabularySize || vocabulary.size);
  const scores = model.labels.map(label => {
    const bucket = model.classes[label];
    const featureTotal = Object.values(bucket.features).reduce((a,b) => a+b, 0);
    let score = Math.log(bucket.documents / totalDocs);
    for (const feature of features) score += Math.log(((bucket.features[feature] || 0) + model.alpha) / (featureTotal + model.alpha * vocabSize));
    return { label, score };
  }).sort((a,b) => b.score - a.score);
  const max = scores[0].score, exp = scores.map(x => Math.exp(x.score - max)), sum = exp.reduce((a,b) => a+b, 0);
  const confidence = exp[0] / sum, margin = scores.length > 1 ? (exp[0] - exp[1]) / sum : confidence;
  const accepted = confidence >= 0.30 && margin >= 0.035;
  return { intent: accepted ? scores[0].label : 'unclear', candidate: scores[0].label, confidence, margin, trainedExamples: model.trainingExamples || 0 };
}
module.exports = { classifyIntent };
