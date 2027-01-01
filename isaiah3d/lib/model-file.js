'use strict';

const DEFAULT_MAX_BYTES = 30 * 1024 * 1024;

function decodeStlData(value, maxBytes = DEFAULT_MAX_BYTES) {
  const limitMessage = maxBytes < 1024 * 1024
    ? 'The STL file must be ' + maxBytes + ' bytes or smaller.'
    : 'The STL file must be ' + Math.ceil(maxBytes / (1024 * 1024)) + ' MB or smaller.';
  let encoded = String(value || '').trim();
  if (!encoded) throw new Error('Choose an STL file to attach.');
  if (/^data:/i.test(encoded)) {
    const comma = encoded.indexOf(',');
    if (comma < 0 || !/;base64(?:;|$)/i.test(encoded.slice(0, comma))) {
      throw new Error('The uploaded file could not be read. Please choose the STL again.');
    }
    encoded = encoded.slice(comma + 1);
  }
  if (!encoded || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) || encoded.length % 4 === 1) {
    throw new Error('The uploaded file is not valid base64 data.');
  }
  if (encoded.length > Math.ceil(maxBytes * 4 / 3) + 8) {
    throw new Error(limitMessage);
  }
  const buffer = Buffer.from(encoded, 'base64');
  if (!buffer.length) throw new Error('The uploaded STL file is empty.');
  if (buffer.length > maxBytes) throw new Error('The STL file must be 30 MB or smaller.');
  let binaryStl = false;
  if (buffer.length >= 84) {
    const triangles = buffer.readUInt32LE(80);
    binaryStl = triangles > 0 && 84 + triangles * 50 === buffer.length;
  }
  const header = buffer.subarray(0, Math.min(buffer.length, 512)).toString('latin1');
  const footer = buffer.subarray(Math.max(0, buffer.length - 512)).toString('latin1');
  const asciiStl = /^\s*solid(?:\s|$)/i.test(header)
    && /\bfacet\s+normal\b/i.test(header)
    && /\bouter\s+loop\b/i.test(header)
    && /\bvertex\b/i.test(header)
    && /\bendfacet\b/i.test(footer)
    && /\bendsolid\b/i.test(footer);
  if (!binaryStl && !asciiStl) {
    throw new Error('That file does not appear to be a valid STL 3D model. Please upload an .stl file.');
  }
  return buffer;
}

module.exports = { decodeStlData, DEFAULT_MAX_BYTES };
