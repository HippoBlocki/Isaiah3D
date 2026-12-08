'use strict';
// Copies the browser files that come from npm packages (three.js and the two fonts) into /public after `npm install`,
// so they do not have to be stored in the repository.
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..'); const nm = path.join(root, 'node_modules'); const pub = path.join(root, 'public');
const copy = (from, to) => { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); };
try {
  copy(path.join(nm, 'three', 'build', 'three.module.min.js'), path.join(pub, 'vendor', 'three.module.js'));
  const fonts = [['inter', [400, 500, 600, 700]], ['space-grotesk', [500, 700]]];
  for (const [fam, weights] of fonts) for (const w of weights) { const f = `${fam}-latin-${w}-normal.woff2`; copy(path.join(nm, '@fontsource', fam, 'files', f), path.join(pub, 'fonts', f)); }
  console.log('Isaiah 3D: copied three.js and fonts into public/');
} catch (e) { console.error('Isaiah 3D postinstall could not copy front-end files:', e.message); process.exitCode = 1; }
