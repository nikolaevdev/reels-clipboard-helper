// ==UserScript==
// @name         Reels Clipboard
// @namespace    urn:reels-clipboard:local
// @version      3.0.2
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
  function pickLargestFromSrcset(srcset) {
    return (srcset || '').split(',').map(part => {
      const [url, size = '0w'] = part.trim().split(/\s+/);
      return {url: trustedUrl(url), size: parseFloat(size) || 0};
    }).filter(item => item.url).sort((a,b) => b.size-a.size)[0]?.url || null;
  }
  function source(el, kind) {
    const raw = el.currentSrc || el.src || (kind === 'video' ? el.querySelector('source')?.src : '');
    // Never substitute a poster or an alternate source for a playing blob video.
    return trustedUrl(raw) || (kind === 'image' ? pickLargestFromSrcset(el.getAttribute('srcset')) : null);
  }
  function candidate(el, vw, vh, style) {
    if (!el.isConnected || !el.getClientRects().length || style.display === 'none' ||
        style.visibility === 'hidden' || style.visibility === 'collapse' || Number(style.opacity) === 0) return null;
    const kind = el.tagName === 'VIDEO' ? 'video' : 'image';
    const r = el.getBoundingClientRect();
    const min = kind === 'video' ? 120 : 160;
    if (r.width < min || r.height < min) return null;
    const visibleArea = Math.max(0, Math.min(r.right,vw)-Math.max(r.left,0)) *
                        Math.max(0, Math.min(r.bottom,vh)-Math.max(r.top,0));
    if (visibleArea < 16000) return null;
    const url = source(el, kind);
    // Keep an active video selectable even without a direct URL, but never send it to the host.
    if (!url && kind !== 'video') return null;
    const distanceToCenter = Math.abs(r.top+r.height/2-vh/2) + Math.abs(r.left+r.width/2-vw/2)*0.28;
    const priority = (kind === 'video' ? 240 : 170) + (el.closest('article') ? 60 : 0) +
                     (el.closest('[role="dialog"]') ? 70 : 0) + Math.min(120,visibleArea/8500);
    return {el,kind,url,r,visibleArea,distanceToCenter,priority};
  }
  function compare(a,b) {
    const diff = b.priority-a.priority;
    return Math.abs(diff)>25 ? diff : a.distanceToCenter-b.distanceToCenter || b.visibleArea-a.visibleArea;
  }
  function position(r,vw,vh) {
    const width=136,height=38,margin=10;
    let left=r.right-width-margin;
    if(r.width<width+margin*2) left=r.left+Math.max(0,(r.width-width)/2);
    return {left:Math.round(Math.max(8,Math.min(left,vw-width-8))),top:Math.round(Math.max(8,Math.min(r.top+margin,vh-height-8)))};
  }
  if (typeof document === 'undefined' && typeof module === 'object') { module.exports = {trustedUrl,makeUri,pickLargestFromSrcset,candidate,compare,position}; return; }
  if (window.top !== window.self || location.origin !== 'https://www.instagram.com') return;
  const BUTTON_ID = 'reelsclipboard-v3-overlay', TOAST_ID = BUTTON_ID+'-status';
  if (document.getElementById(BUTTON_ID)) return;
  GM_addStyle(`      #${BUTTON_ID} {
        position: fixed;
        z-index: 2147483647;
        box-sizing: border-box;
        width: 136px;
        min-width: 136px;
        height: 38px;
        border: 1px solid rgba(255, 255, 255, 0.28);
        border-radius: 999px;
        display: none;
        align-items: center;
        justify-content: center;
        gap: 7px;
        padding: 0 13px;
        cursor: pointer;
        color: #ffffff;
        background: rgba(17, 24, 39, 0.46);
        box-shadow: 0 10px 26px rgba(0, 0, 0, 0.22);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        font-family: Arial, sans-serif;
        font-size: 13px;
        font-weight: 700;
        line-height: 1;
        opacity: 0.66;
        transition:
          transform 0.14s ease,
          opacity 0.14s ease,
          background 0.14s ease,
          border-color 0.14s ease,
          box-shadow 0.14s ease;
      }

      #${BUTTON_ID}:hover {
        opacity: 1;
        transform: translateY(-1px);
        border-color: rgba(255, 255, 255, 0.5);
        background: linear-gradient(135deg, rgba(79, 70, 229, 0.94), rgba(236, 72, 153, 0.94));
        box-shadow: 0 14px 32px rgba(79, 70, 229, 0.32);
      }

      #${BUTTON_ID}:active {
        transform: translateY(0) scale(0.98);
      }

      #${BUTTON_ID} .rcp-icon {
        font-size: 15px;
        line-height: 1;
      }

      #${BUTTON_ID} .rcp-label {
        max-width: 96px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      #${BUTTON_ID} .rcp-badge {
        width: 8px;
        height: 8px;
        border-radius: 999px;
        background: #ffffff99;
        box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.58);
      }

      #${TOAST_ID} {
        position: fixed;
        z-index: 2147483647;
        display: none;
        max-width: 300px;
        padding: 10px 12px;
        border-radius: 14px;
        color: #ffffff;
        background: rgba(17, 24, 39, 0.92);
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.32);
        font-family: Arial, sans-serif;
        font-size: 13px;
        line-height: 1.35;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
      }

      #${BUTTON_ID}:focus-visible { outline: 2px solid white; outline-offset: 2px; }
      #${TOAST_ID} { pointer-events:none; box-sizing:border-box; max-width:min(300px, calc(100vw - 24px)); }
`);
  const button = document.createElement('button'); button.id=BUTTON_ID; button.type='button';
  const icon=document.createElement('span'); icon.className='rcp-icon';
  const label=document.createElement('span'); label.className='rcp-label';
  const badge=document.createElement('span'); badge.className='rcp-badge'; badge.setAttribute('aria-hidden','true');
  button.append(icon,label,badge);
  const status=document.createElement('div'); status.id=TOAST_ID; status.setAttribute('role','status');
  document.documentElement.append(button,status);
  console.info('[Reels Clipboard 3.0.2] userscript started');
  let current=null, frame=0, toastTimer=0, lastLaunch=-Infinity;
  function notify(message) {
    const r=button.getBoundingClientRect();
    status.textContent=message;
    status.style.left=`${Math.max(12,Math.min(r.left-210,innerWidth-312))}px`;
    status.style.top=`${Math.max(12,Math.min(r.top+48,innerHeight-94))}px`;
    status.style.display='block'; clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>{status.style.display='none';},5200);
  }
  function getCandidate(el) { return candidate(el,innerWidth,innerHeight,getComputedStyle(el)); }
  function getVisibleMedia() { return Array.from(document.querySelectorAll('video,img'),getCandidate).filter(Boolean).sort(compare)[0] || null; }
  function update() {
    frame=0;
    current=document.hidden ? null : getVisibleMedia();
    if (!current) { button.style.display='none'; return; }
    const {r,kind}=current;
    const p=position(r,innerWidth,innerHeight);
    button.style.left=`${p.left}px`; button.style.top=`${p.top}px`;
    icon.textContent=kind==='image'?'▧':'⧉'; label.textContent=kind==='image'?'Фото':'Видео';
    button.title=kind==='image'?'Скопировать фото как файл':'Скопировать видео как файл';
    button.setAttribute('aria-label',button.title);
    button.style.display='flex';
  }
  function schedule() { if (!frame) frame=requestAnimationFrame(update); }
  button.addEventListener('click', event=>{
    event.preventDefault(); event.stopImmediatePropagation();
    if (!event.isTrusted || performance.now()-lastLaunch<1500) return;
    const media=current && getCandidate(current.el);
    if (!media || getVisibleMedia()?.el !== media.el) { notify('Медиа изменилось. Повторите попытку.'); schedule(); return; }
    const uri=makeUri(media.kind,media.url);
    if (!uri) { notify('Нет прямой HTTPS-ссылки или ссылка слишком длинная. Blob/DASH не поддерживаются.'); return; }
    lastLaunch=performance.now();
    try { location.assign(uri); notify('Запрос отправлен. Подтвердите копирование в окне приложения.'); }
    catch { notify('Не удалось открыть приложение. Проверьте установку Reels Clipboard.'); }
  },true);
  addEventListener('scroll',schedule,{capture:true,passive:true});
  addEventListener('resize',schedule,{passive:true});
  document.addEventListener('visibilitychange',schedule);
  document.addEventListener('loadedmetadata',schedule,true);
  document.addEventListener('load',schedule,true);
  setInterval(()=>{if(!document.hidden) schedule();},900);
  schedule();
})();
