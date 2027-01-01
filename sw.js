'use strict';
/* Offline-first service worker. The whole app shell is cached on install, so the gate, fees and dashboards keep
   working with no signal. A new version waits until the person taps "Refresh" in the update bar. */
const VERSION = '7fd4e83ac2', CACHE = 'gym-app-' + VERSION;
const SHELL = [
 "./",
 "DEPLOY.md",
 "README.md",
 "css/app.css",
 "css/fonts.css",
 "fonts/big-shoulders-display-latin-700-normal.woff2",
 "fonts/big-shoulders-display-latin-800-normal.woff2",
 "fonts/big-shoulders-display-latin-900-normal.woff2",
 "fonts/big-shoulders-display-latin-ext-700-normal.woff2",
 "fonts/big-shoulders-display-latin-ext-800-normal.woff2",
 "fonts/big-shoulders-display-latin-ext-900-normal.woff2",
 "fonts/hanken-grotesk-latin-400-normal.woff2",
 "fonts/hanken-grotesk-latin-500-normal.woff2",
 "fonts/hanken-grotesk-latin-600-normal.woff2",
 "fonts/hanken-grotesk-latin-700-normal.woff2",
 "fonts/hanken-grotesk-latin-800-normal.woff2",
 "fonts/hanken-grotesk-latin-ext-400-normal.woff2",
 "fonts/hanken-grotesk-latin-ext-500-normal.woff2",
 "fonts/hanken-grotesk-latin-ext-600-normal.woff2",
 "fonts/hanken-grotesk-latin-ext-700-normal.woff2",
 "fonts/hanken-grotesk-latin-ext-800-normal.woff2",
 "icons/apple-touch-icon.png",
 "icons/favicon-32.png",
 "icons/icon-192.png",
 "icons/icon-512.png",
 "icons/icon.svg",
 "icons/maskable-512.png",
 "index.html",
 "js/auth.js",
 "js/charts.js",
 "js/cloud.js",
 "js/config.js",
 "js/main.js",
 "js/pwa.js",
 "js/store.js",
 "js/util.js",
 "js/views-admin.js",
 "js/views-desk.js",
 "js/views-owner.js",
 "js/views-portal.js",
 "js/views-site.js",
 "js/views-start.js",
 "manifest.webmanifest",
 "vendor/jsQR.js",
 "vendor/qrcode.js"
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('gym-app-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('message', e => { if (e.data === 'skip-waiting') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;            // WhatsApp, Maps and phone links go straight to the network
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(r, { ignoreSearch: true }) || (r.mode === 'navigate' ? await c.match('index.html') : undefined);
    if (hit) return hit;
    try { return await fetch(r); } catch (err) { return new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } }); }
  })());
});
