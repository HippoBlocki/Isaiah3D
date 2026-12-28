'use strict';
// Build uniquely named static entry files for the model-feedback update.
// This forces Cloudflare's asset manifest to reference the current chatbot/admin
// modules even when an older same-name asset bundle is cached.
const fs = require('node:fs');
const path = require('node:path');
const pub = path.join(__dirname, '..', 'public');
const read = (name) => fs.readFileSync(path.join(pub, name), 'utf8');
const write = (name, value) => fs.writeFileSync(path.join(pub, name), value);

function replaceExactly(source, from, to, label) {
  const count = source.split(from).length - 1;
  if (count !== 1) throw new Error(label + ': expected one source reference, found ' + count);
  return source.replace(from, to);
}

const app = replaceExactly(read('app.js'), "import('./admin.js')", "import('./admin-feedback.js')", 'app admin import');
const admin = replaceExactly(read('admin.js'), "import('./modelcreator-ui.js')", "import('./modelcreator-ui-feedback.js')", 'admin Model Creator import');
const ui = read('modelcreator-ui.js');
const indexSource = read('index.html');
const oldEntry = '<script type="module" src="/app.js"></script>';
const versionedEntry = '<script type="module" src="/app-feedback.js"></script>';
const index = indexSource.includes(versionedEntry)
  ? indexSource
  : replaceExactly(indexSource, oldEntry, versionedEntry, 'index app entry');

write('app-feedback.js', '/* Versioned customer entry for the automatic model feedback loop. */\n' + app);
write('admin-feedback.js', '/* Versioned admin entry for the automatic model feedback loop. */\n' + admin);
write('modelcreator-ui-feedback.js', '/* Versioned Model Creator module for the automatic model feedback loop. */\n' + ui);
write('index.html', index);
console.log('Built versioned chatbot, admin, and Model Creator browser assets.');
