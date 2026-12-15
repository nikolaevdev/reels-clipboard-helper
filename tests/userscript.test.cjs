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
const {candidate,compare,position,pickLargestFromSrcset}=require('../userscript/reels-clipboard.user.js');
const style={display:'block',visibility:'visible',opacity:'1'};
function media(tag='IMG',left=120,top=80,width=515,height=600,src='https://a.fbcdn.net/a.jpg',extra={}) {
  return {tagName:tag,isConnected:true,currentSrc:src,getClientRects:()=>[1],getBoundingClientRect:()=>({left,top,width,height,right:left+width,bottom:top+height}),closest:()=>null,getAttribute:()=>null,querySelector:()=>null,...extra};
}
test('original overlay coordinates',()=>{const c=candidate(media(),1344,900,style);assert.ok(c);assert.deepEqual(position(c.r,1344,900),{left:489,top:90});});
test('excludes avatars, offscreen and hidden media',()=>{assert.equal(candidate(media('IMG',0,0,80,80),1344,900,style),null);assert.equal(candidate(media('IMG',0,1000),1344,900,style),null);assert.equal(candidate(media(),1344,900,{...style,display:'none'}),null);});
test('visible video can be detected without hit testing',()=>{assert.ok(candidate(media('VIDEO',120,80,150,300,'https://a.fbcdn.net/a.mp4'),1344,900,{...style,pointerEvents:'none'}));});
test('blob video preferred over nearby image but cannot launch host',()=>{const a=candidate(media('VIDEO',120,80,515,600,'blob:https://www.instagram.com/a'),1344,900,style);const b=candidate(media(),1344,900,style);assert.equal([b,a].sort(compare)[0],a);assert.equal(makeUri(a.kind,a.url),null);});
test('srcset fallback preserves allowlist',()=>{assert.equal(pickLargestFromSrcset('https://a.fbcdn.net/a.jpg 320w, https://a.fbcdn.net/b.jpg 640w, https://evil.test/c.jpg 1280w'),'https://a.fbcdn.net/b.jpg');});
