'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { decodeStlData } = require('../lib/model-file');

function binaryStl() {
  const buffer = Buffer.alloc(134);
  buffer.write('Isaiah 3D test', 0, 'ascii');
  buffer.writeUInt32LE(1, 80);
  buffer.writeFloatLE(0, 84);
  buffer.writeFloatLE(0, 88);
  buffer.writeFloatLE(1, 92);
  [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((value, i) => buffer.writeFloatLE(value, 96 + i * 4));
  return buffer;
}

function asciiStl() {
  return Buffer.from([
    'solid test-model',
    ' facet normal 0 0 1',
    '  outer loop',
    '   vertex 0 0 0',
    '   vertex 1 0 0',
    '   vertex 0 1 0',
    '  endloop',
    ' endfacet',
    'endsolid test-model'
  ].join('\n'), 'ascii');
}

test('accepts a binary STL and preserves its bytes', () => {
  const input = binaryStl();
  assert.deepEqual(decodeStlData(input.toString('base64')), input);
});

test('accepts an ASCII STL sent as a data URL', () => {
  const input = asciiStl();
  const dataUrl = 'data:model/stl;base64,' + input.toString('base64');
  assert.deepEqual(decodeStlData(dataUrl), input);
});

test('rejects non-STL file contents', () => {
  assert.throws(() => decodeStlData(Buffer.from('not a 3D file').toString('base64')), /valid STL/i);
});

test('rejects empty uploads', () => {
  assert.throws(() => decodeStlData(''), /choose an STL/i);
});

test('enforces the caller-supplied file-size limit', () => {
  const input = binaryStl();
  assert.throws(() => decodeStlData(input.toString('base64'), 100), /100 bytes or smaller/i);
});
