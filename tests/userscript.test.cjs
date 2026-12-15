const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { trustedUrl, makeUri } = require('../userscript/reels-clipboard.user.js');
const url = 'https://scontent.cdninstagram.com/a.mp4?x=1&y=%2B';
test('valid CDN URLs and preserved signed query', () => {
  assert.equal(trustedUrl(url), url);
  assert.equal(trustedUrl('https://a.fbcdn.net/a.jpg'), 'https://a.fbcdn.net/a.jpg');
  assert.equal(Buffer.from(makeUri('video',url).split('/').pop(),'base64url').toString(),url);
});
test('matches Rust protocol fixture byte for byte', () => {
  assert.equal(makeUri('video',url),fs.readFileSync(path.join(__dirname,'protocol-fixture.txt'),'utf8').trim());
});
test('rejects spoofed host, credentials, ports, fragments, controls and unsupported schemes', () => {
  for (const bad of [null, '', 'blob:https://www.instagram.com/a', 'data:image/png;base64,abc', 'http://cdninstagram.com/a','https://cdninstagram.com.evil.test/a','https://evilcdninstagram.com/a','https://user:pass@cdninstagram.com/a','https://cdninstagram.com@evil.test/a','https://cdninstagram.com:443/a','https://cdninstagram.com:444/a','https://127.0.0.1/a','https://instagram.com/a','https://cdninstagram.com/a#','https://cdninstagram.com/a\n','https://cdninstagram.com\\@evil.test/a','https://%63dninstagram.com/a']) assert.equal(makeUri('video',bad),null,String(bad));
});
test('rejects unknown type and oversized protocol', () => {
  assert.equal(makeUri('file',url),null);
  assert.equal(makeUri('video','https://cdninstagram.com/'+ 'x'.repeat(8000)),null);
  const uri=makeUri('video','https://cdninstagram.com/'+ 'x'.repeat(5500));
  assert.ok(uri.length<=7500);
});
test('protocol contains only URL-safe characters', () => {
  const uri=makeUri('image','https://a.fbcdn.net/фото.jpg?x=%22%26%3B');
  assert.match(uri,/^reelsclipboard:\/\/copy\/v1\/image\/[A-Za-z0-9_-]+$/);
});
