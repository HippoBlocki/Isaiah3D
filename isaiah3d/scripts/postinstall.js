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

async function installWordList() {
  const target = path.join(pub, 'english-lexicon.json');
  const attribution = path.join(pub, 'english-lexicon-ATTRIBUTION.txt');
  const url = 'https://raw.githubusercontent.com/mastermunj/english-lexicon/main/data/serialized.json';
  const response = await fetch(url);
  if (!response.ok) throw new Error('Could not download the English word list (HTTP ' + response.status + ').');
  const words = await response.json();
  if (!Array.isArray(words) || words.length < 500000 || words.some((word) => typeof word !== 'string' || !/^[a-z]+$/.test(word))) {
    throw new Error('The English word list failed its 500,000-word validation.');
  }
  words.sort();
  fs.writeFileSync(target, JSON.stringify(words));
  fs.writeFileSync(attribution,
    'English Lexicon word list\n' +
    'Source: https://github.com/mastermunj/english-lexicon\n' +
    'Repository license: MIT (see the source repository LICENSE file).\n' +
    'The source repository aggregates word lists from multiple public-domain sources.\n'
  );
  console.log('Isaiah 3D: installed ' + words.length.toLocaleString() + ' English words.');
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
