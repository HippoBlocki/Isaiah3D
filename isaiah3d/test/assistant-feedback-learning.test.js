'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

const calls = [];
let schema = '';
const fakeDb = { exec(sql) { schema += String(sql || '') + '\n'; } };
const fakeQ = {
  run(sql, ...args) {
    calls.push({ kind: 'run', sql: String(sql), args });
    return { changes: 1, lastInsertRowid: 17 };
  },
  get(sql, ...args) {
    calls.push({ kind: 'get', sql: String(sql), args });
    if (String(sql).includes('SELECT id FROM ai_unanswered')) return null;
    if (String(sql).includes('COUNT(*) c')) return { c: 0 };
    return null;
  },
  all(sql, ...args) {
    calls.push({ kind: 'all', sql: String(sql), args });
    return [];
  }
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === './core' && parent?.filename?.endsWith(path.join('lib', 'learn.js'))) {
    return { db: fakeDb, q: fakeQ, nowIso: () => '2027-01-01T00:00:00.000Z' };
  }
  return originalLoad.call(this, request, parent, isMain);
};
let learn;
try {
  learn = require('../lib/learn');
} finally {
  Module._load = originalLoad;
}

test('negative feedback saves the full failed question and answer for owner review', () => {
  calls.length = 0;
  const longAnswer = ('This answer contains useful context that must not be cut off at two hundred characters. ').repeat(8)
    + 'Contact support@example.com or call 555-867-5309 at 123 Main Street. password is swordfish';
  learn.recordFeedback({
    question: 'Where can I get a custom dragon?',
    answer: longAnswer,
    helpful: false,
    kb_id: 0
  });

  const feedback = calls.find((x) => x.sql.includes('INSERT INTO ai_feedback'));
  const correction = calls.find((x) => x.sql.includes('INSERT INTO ai_corrections'));
  assert.ok(feedback, 'feedback history should be retained');
  assert.ok(correction, 'a negative rating should create an owner-review item');
  assert.ok(feedback.args[1].length > 200, 'the failed answer should no longer be truncated to 200 characters');
  assert.equal(correction.args[0], 'where can i get a custom dragon');
  assert.ok(correction.args[1].includes('[email removed]'));
  assert.ok(correction.args[1].includes('[number removed]'));
  assert.ok(correction.args[1].includes('[address removed]'));
  assert.ok(correction.args[1].includes('password [redacted]'));
  assert.ok(correction.sql.includes('ON CONFLICT(question,failed_answer)'));
  assert.ok(!calls.some((x) => x.sql.includes('INSERT INTO ai_alias')), 'negative feedback must not teach a public alias');
  assert.ok(!calls.some((x) => x.sql.includes('INSERT INTO ai_kb')), 'negative feedback must not publish a new answer');
});

test('repeat reports are consolidated and reopened after a previous approval', () => {
  calls.length = 0;
  learn.recordFeedback({ question: 'Why does this print look different?', answer: 'The same failed answer.', helpful: false, kb_id: 0 });
  const sql = calls.find((x) => x.sql.includes('INSERT INTO ai_corrections'))?.sql || '';
  assert.ok(sql.includes('occurrences=MIN(ai_corrections.occurrences+1,1000)'));
  assert.ok(sql.includes("status=CASE WHEN ai_corrections.status='approved' THEN 'needs_review'"));
});
test('review-text sanitization removes private contact details', () => {
  const safe = learn.reviewText('Email me at person@example.com, call 555-867-5309, or visit 12 Oak Street. token: abc123');
  assert.doesNotMatch(safe, /person@example\.com|555-867-5309|12 Oak Street/i);
  assert.match(safe, /\[email removed\]/);
  assert.match(safe, /\[number removed\]/);
  assert.match(safe, /\[address removed\]/);
});

test('only an owner-approved correction is marked as taught', () => {
  calls.length = 0;
  assert.equal(learn.markCorrectionTaught(5, 42), true);
  const update = calls.find((x) => x.sql.includes('UPDATE ai_corrections'));
  assert.ok(update);
  assert.match(update.sql, /status='approved'/);
  assert.deepEqual(update.args.slice(0, 1), [42]);
  assert.deepEqual(update.args.slice(2), [5]);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS ai_corrections/);
});
