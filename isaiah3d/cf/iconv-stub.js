// Tiny stand-in for iconv-lite on Cloudflare: the store only ever receives UTF-8.
const { StringDecoder } = require('string_decoder');
module.exports = {
  encodingExists: (e) => /^utf-?8$/i.test(String(e)),
  decode: (b) => Buffer.from(b).toString('utf8'),
  encode: (s) => Buffer.from(String(s), 'utf8'),
  getDecoder: () => { const d = new StringDecoder('utf8'); return { write: (b) => d.write(Buffer.from(b)), end: () => d.end() }; },
  getEncoder: () => ({ write: (s) => Buffer.from(String(s), 'utf8'), end: () => undefined }),
};
