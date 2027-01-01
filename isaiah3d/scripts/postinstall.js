'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const nm = path.join(root, 'node_modules');
const pub = path.join(root, 'public');
const copy = (from, to) => {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
};

const ATTRIBUTION_TEXT =
  'English Lexicon word list\\n' +
  'Source: https://github.com/mastermunj/english-lexicon\\n' +
  'Repository license: MIT (see the source repository LICENSE file).\\n' +
  'The source repository aggregates word lists from multiple public-domain sources.\\n';

function validWordList(words) {
  return Array.isArray(words)
    && words.length >= 500000
    && words.every((word) => typeof word === 'string' && /^[a-z]+$/.test(word));
}

function readValidWordList(file) {
  try {
    const words = JSON.parse(fs.readFileSync(file, 'utf8'));
    return validWordList(words) ? words : null;
  } catch {
    return null;
  }
}

async function installWordList() {
  const target = path.join(pub, 'english-lexicon.json');
  const attribution = path.join(pub, 'english-lexicon-ATTRIBUTION.txt');

  // The validated, pinned dictionary is committed with the application.
  // Use it first so ordinary deployments do not depend on GitHub being reachable.
  const bundled = readValidWordList(target);
  if (bundled) {
    if (!fs.existsSync(attribution)) fs.writeFileSync(attribution, ATTRIBUTION_TEXT);
    console.log('Isaiah 3D: using bundled English lexicon (' + bundled.length.toLocaleString() + ' words).');
    return;
  }

  // A missing or invalid bundled file may be repaired from the upstream source,
  // but a stalled network must not hang the entire website deployment.
  const url = 'https://raw.githubusercontent.com/mastermunj/english-lexicon/main/data/serialized.json';
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error('Could not download the English word list (HTTP ' + response.status + ').');
  const words = await response.json();
  if (!validWordList(words)) {
    throw new Error('The English word list failed its 500,000-word validation.');
  }

  words.sort();
  const temporary = target + '.' + process.pid + '.tmp';
  fs.writeFileSync(temporary, JSON.stringify(words));
  fs.renameSync(temporary, target);
  fs.writeFileSync(attribution, ATTRIBUTION_TEXT);
  console.log('Isaiah 3D: repaired English lexicon (' + words.length.toLocaleString() + ' words).');
}

async function main() {
  copy(path.join(nm, 'three', 'build', 'three.module.min.js'), path.join(pub, 'vendor', 'three.module.js'));
  const fonts = [['inter', [400, 500, 600, 700]], ['space-grotesk', [500, 700]]];
  for (const [family, weights] of fonts) {
    for (const weight of weights) {
      const file = family + '-latin-' + weight + '-normal.woff2';
      copy(path.join(nm, '@fontsource', family, 'files', file), path.join(pub, 'fonts', file));
    }
  }
  await installWordList();
  console.log('Isaiah 3D: copied browser assets and installed the shared English lexicon.');
}

main().catch((error) => {
  console.error('Isaiah 3D postinstall failed:', error.message);
  process.exitCode = 1;
});
