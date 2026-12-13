'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const qr = require('../src/qrcode.js');

test('QR is deterministic and includes finder patterns, quiet zone, and no secret in SVG markup', () => {
  const token = 'https://club.example/vedettencup/?pair=qa-one-time-token_0123456789';
  const m = qr.matrix(token);
  assert.equal((m.length - 17) % 4, 0);
  assert(m.length >= 21);
  assert.deepEqual(m, qr.matrix(token));
  for (const [ox, oy] of [[0, 0], [m.length - 7, 0], [0, m.length - 7]]) {
    for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
      assert.equal(m[oy + y][ox + x], x === 0 || x === 6 || y === 0 || y === 6 || (x >= 2 && x <= 4 && y >= 2 && y <= 4));
    }
  }
  const svg = qr.svg(token, 320);
  assert(svg.includes(`viewBox="0 0 ${m.length + 8} ${m.length + 8}"`));
  assert(svg.includes('width="320"'));
  assert(!svg.includes('qa-one-time-token'));
  assert(!svg.includes('<script'));
  assert(!svg.includes('<image'));
  assert.equal(qr.offline, true);
});

test('QR safely encodes UTF-8 data and rejects empty/oversized content', () => {
  assert(qr.matrix('https://club.example/?naam=René&tafel=1').length >= 21);
  assert.throws(() => qr.svg(''), /ontbreekt/);
  assert.throws(() => qr.svg('x'.repeat(1801)), /te lang/);
  assert(qr.svg('<script>alert(1)</script>', 5000).includes('width="1200"'));
});
