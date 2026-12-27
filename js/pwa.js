'use strict';
/* Install button, update bar and service worker registration. Only runs on https or localhost. */
let deferredInstall = null;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
function showInstall() { const b = document.getElementById('installbtn'); if (b) b.hidden = isStandalone() || !(deferredInstall || isIos()); }
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; showInstall(); });
window.addEventListener('appinstalled', () => { deferredInstall = null; showInstall(); try { toast('App installed'); } catch (e) { } });
ACT.install = async () => {
  if (deferredInstall) { deferredInstall.prompt(); await deferredInstall.userChoice.catch(() => { }); deferredInstall = null; showInstall(); return; }
  if (isIos()) openModal(`<div class="mh"><h2>Install on iPhone</h2><button class="x" data-act="close" aria-label="Close">×</button></div><ol style="padding-left:20px;display:flex;flex-direction:column;gap:8px;margin:0 0 14px"><li>Open this page in Safari.</li><li>Tap the Share button.</li><li>Choose <b>Add to Home Screen</b>.</li></ol><button class="btn primary block" data-act="close">Got it</button>`);
};
function updateBar(reg) {
  if (document.getElementById('updatebar')) return;
  const d = document.createElement('div'); d.id = 'updatebar'; d.setAttribute('role', 'status');
  d.innerHTML = '<span>A new version is ready.</span><button class="btn primary" type="button">Refresh</button>';
  d.querySelector('button').onclick = () => { reg.waiting && reg.waiting.postMessage('skip-waiting'); };
  document.body.appendChild(d);
}
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then(reg => {
      if (reg.waiting && navigator.serviceWorker.controller) updateBar(reg);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing; if (!w) return;
        w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) updateBar(reg); });
      });
    }).catch(() => { });
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) return; reloading = true; location.reload(); });
  });
}
showInstall();
