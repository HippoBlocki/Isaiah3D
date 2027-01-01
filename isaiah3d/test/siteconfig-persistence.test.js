'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

test('site editor text edits, deletions, and colors survive a module reload', () => {
  // Simulate the persistent SQLite settings table while reloading the site-config
  // module as if the server/browser had been refreshed or restarted.
  const values = new Map();
  const history = [];
  const q = {
    get(sql, key) {
      if (sql.includes('SELECT v FROM site_config')) {
        return values.has(key) ? { v: values.get(key) } : null;
      }
      if (sql.includes('SELECT snapshot FROM site_history')) {
        const row = history.find((x) => x.id === key);
        return row ? { snapshot: row.snapshot } : null;
      }
      return null;
    },
    run(sql, ...args) {
      if (sql.includes('INSERT INTO site_config')) values.set(args[0], args[1]);
      else if (sql.includes('INSERT INTO site_history')) history.push({ id: history.length + 1, at: args[0], admin: args[1], label: args[2], snapshot: args[3] });
      return { changes: 1 };
    },
    all(sql) {
      if (sql.includes('site_history')) return history.map(({ id, at, admin, label }) => ({ id, at, admin, label }));
      return [];
    },
  };
  const corePath = require.resolve('../lib/core');
  const configPath = require.resolve('../lib/siteconfig');
  const originalCore = require.cache[corePath];
  const originalConfig = require.cache[configPath];
  require.cache[corePath] = { id: corePath, filename: corePath, loaded: true, exports: { db: { exec() {} }, q, nowIso: () => '2027-01-01T00:00:00.000Z' } };
  try {
    delete require.cache[configPath];
    let config = require('../lib/siteconfig');
    const initial = config.get();
    const changed = config.save({
      theme: { ...initial.theme, colors: { ...initial.theme.colors, neon: '#123abc' } },
      edits: {
        'Original headline': { t: 'Updated headline' },
        'Old subtitle': { t: '' },
      },
      layout: initial.layout,
    }, 'test-admin', 'Persistence regression');
    assert.equal(changed.theme.colors.neon, '#123abc');
    assert.equal(changed.edits['Original headline'].t, 'Updated headline');
    assert.equal(changed.edits['Old subtitle'].t, '');
    // Reload the module and re-read the database, matching a fresh page/server read.
    delete require.cache[configPath];
    config = require('../lib/siteconfig');
    const afterRefresh = config.get();
    assert.equal(afterRefresh.theme.colors.neon, '#123abc');
    assert.equal(afterRefresh.edits['Original headline'].t, 'Updated headline');
    assert.equal(afterRefresh.edits['Old subtitle'].t, '');
    assert.equal(config.publicConfig().css.includes('--neon:#123abc'), true);
    assert.equal(config.history().length, 1);
  } finally {
    delete require.cache[configPath];
    if (originalConfig) require.cache[configPath] = originalConfig;
    delete require.cache[corePath];
    if (originalCore) require.cache[corePath] = originalCore;
  }
});
