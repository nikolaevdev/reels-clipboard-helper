// ==UserScript==
// @name         Reels Clipboard
// @namespace    urn:reels-clipboard:local
// @version      3.0.0
// @description  Копирование видимого медиа Instagram как файла Windows через локальное приложение
// @match        https://www.instagram.com/*
// @run-at       document-idle
// @noframes
// @grant        GM_addStyle
// @license      MIT
// ==/UserScript==
(() => {
  'use strict';
  const MAX_URI = 7500;
  function trustedUrl(raw) {
    if (typeof raw !== 'string' || !raw.startsWith('https://') || /[\s\x00-\x1f\x7f\\]/u.test(raw)) return null;
    const authority = raw.slice(8).split(/[/?#]/, 1)[0];
    if (/[@:%]/.test(authority)) return null;
    try {
      const u = new URL(raw);
      if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hash || raw.includes('#')) return null;
      if (!['cdninstagram.com', 'fbcdn.net'].some(s => u.hostname === s || u.hostname.endsWith('.' + s))) return null;
      return u.href;
    } catch { return null; }
  }
  function makeUri(kind, raw) {
    const url = trustedUrl(raw);
    if (!url || !['image','video'].includes(kind)) return null;
    const bytes = new TextEncoder().encode(url);
    if (bytes.length > MAX_URI) return null;
    const token = btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    const uri = `reelsclipboard://copy/v1/${kind}/${token}`;
    return uri.length <= MAX_URI ? uri : null;
  }
  if (typeof document === 'undefined' && typeof module === 'object') { module.exports = { trustedUrl, makeUri }; return; }
  if (window.top !== window.self || location.origin !== 'https://www.instagram.com') return;
  const id = 'reelsclipboard-v3-overlay';
  if (document.getElementById(id)) return;
  const css = `#${id}{position:fixed;z-index:2147483647;display:none;align-items:center;gap:6px;padding:8px 12px;border:1px solid #ffffff66;border-radius:999px;background:#111827ce;color:white;font:600 13px/1.3 Arial,sans-serif;cursor:pointer;box-shadow:0 4px 16px #0005;max-width:calc(100vw - 16px)}#${id}:hover{background:#4338ca}#${id}:focus-visible{outline:2px solid white;outline-offset:2px}#${id}-status{position:fixed;z-index:2147483647;bottom:16px;left:50%;transform:translateX(-50%);max-width:calc(100vw - 32px);padding:10px 14px;border-radius:12px;background:#111827;color:white;font:14px/1.4 Arial,sans-serif;pointer-events:none;display:none}`;
  GM_addStyle(css);
  const button = document.createElement('button'); button.id = id; button.type = 'button';
  const status = document.createElement('div'); status.id = id + '-status'; status.setAttribute('role','status');
  document.documentElement.append(button,status);
  let current = null, frame = 0, toastTimer = 0, lastLaunch = -Infinity;
  function notify(message) { status.textContent = message; status.style.display = 'block'; clearTimeout(toastTimer); toastTimer = setTimeout(() => { status.style.display = 'none'; }, 5200); }
  function source(el) { return trustedUrl(el.currentSrc || el.src || (el.tagName === 'VIDEO' ? el.querySelector('source')?.src : '') || ''); }
  function visibleCandidate(el) {
    if (!el.isConnected) return null;
    const kind = el.tagName === 'VIDEO' ? 'video' : 'image';
    const r = el.getBoundingClientRect();
    if (r.width < 160 || r.height < 160 || !el.getClientRects().length) return null;
    const style = getComputedStyle(el);
    if (style.visibility !== 'visible' || style.display === 'none' || Number(style.opacity) === 0) return null;
    const x0 = Math.max(0,r.left), y0 = Math.max(0,r.top), x1 = Math.min(innerWidth,r.right), y1 = Math.min(innerHeight,r.bottom);
    const area = (x1-x0)*(y1-y0);
    if (x1 <= x0 || y1 <= y0 || area < 16000) return null;
    // Avoid selecting a hidden slide or an element behind a dialog.
    const stack = document.elementsFromPoint((x0+x1)/2,(y0+y1)/2).filter(n => n !== button && n !== status);
    const top = stack[0];
    if (!top || !(top === el || el.contains(top) || (stack.includes(el) && el.parentElement?.contains(top)))) return null;
    const url = source(el);
    // Keep an unsupported video selectable so its poster is not copied by mistake.
    if (!url && kind !== 'video') return null;
    const distance = Math.abs((y0+y1)/2-innerHeight/2) + 0.3*Math.abs((x0+x1)/2-innerWidth/2);
    return {el,kind,url,r,score: Math.min(area/1500,200) - distance/3 + (kind==='video'?35:0) + (el.closest('[role="dialog"]')?100:0)};
  }
  function update() {
    frame=0;
    if (document.hidden) { button.style.display='none'; current=null; return; }
    current = Array.from(document.querySelectorAll('video,img'), visibleCandidate).filter(Boolean).sort((a,b)=>b.score-a.score)[0] || null;
    if (!current) { button.style.display='none'; return; }
    const {r,kind} = current;
    button.textContent = kind === 'video' ? '⧉ Копировать видео' : '⧉ Копировать фото';
    button.title = 'Открыть Reels Clipboard для копирования как файла';
    button.style.display='flex';
    button.style.left = `${Math.max(8,Math.min(r.right-button.offsetWidth-10,innerWidth-button.offsetWidth-8))}px`;
    button.style.top = `${Math.max(8,Math.min(r.top+10,innerHeight-button.offsetHeight-8))}px`;
  }
  function schedule() { if (!frame) frame=requestAnimationFrame(update); }
  button.addEventListener('click', event => {
    event.preventDefault(); event.stopImmediatePropagation();
    if (!event.isTrusted || performance.now()-lastLaunch<1500) return;
    const candidate = current && visibleCandidate(current.el);
    if (!candidate) { notify('Медиа изменилось. Повторите попытку.'); schedule(); return; }
    const uri = makeUri(candidate.kind,candidate.url);
    if (!uri) { notify('Нет прямой HTTPS-ссылки или ссылка слишком длинная. Blob/DASH не поддерживаются.'); return; }
    lastLaunch=performance.now();
    // Synchronous navigation in the trusted click; there is no native completion callback.
    try { location.assign(uri); notify('Запрос отправлен. Подтвердите копирование в окне приложения.'); }
    catch { notify('Не удалось открыть приложение. Проверьте установку Reels Clipboard.'); }
  },true);
  addEventListener('scroll',schedule,{capture:true,passive:true});
  addEventListener('resize',schedule,{passive:true});
  document.addEventListener('visibilitychange',schedule);
  document.addEventListener('loadedmetadata',schedule,true);
  document.addEventListener('load',schedule,true);
  // Local DOM only, no network requests or health polling.
  setInterval(()=>{if(!document.hidden) schedule();},900);
  schedule();
})();
