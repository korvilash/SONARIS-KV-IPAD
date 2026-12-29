'use strict';

// Solo guarda la interfaz. Primero la red (nunca se queda una versión antigua);
// la copia sirve para abrir la app sin conexión. El audio, las carátulas y las
// API de Navidrome y Listen no pasan por aquí.
const CACHE = 'sonaris-kv-ipad-shell-v85';
const SHELL = [
  'js/connect.js?v=6',
  'js/wave-rs.js?v=1', 'js/code-waves.js?v=1', 'js/code-wave-reader.js?v=1',
  'js/qrcode.js?v=1', 'js/sonaris-code.js?v=1', 'js/code-ticket.js?v=2', 'js/code-view.js?v=2', 'js/jsQR.js?v=1', 'js/code-scanner.js?v=2',
  './', 'index.html', 'manifest.webmanifest', 'css/app.css?v=29', 'css/wrapped.css?v=3', 'css/wrapped-show.css?v=16',
  'js/device.js?v=1', 'js/boot.js?v=1', 'js/login-storage.js?v=1', 'js/subsonic-api.js?v=3', 'js/lyrics.js?v=5', 'js/listen.js?v=9',
  'js/quality.js?v=6', 'js/sleep-timer.js?v=2', 'js/diagnostics.js?v=14', 'js/media-session.js?v=3', 'js/playback-store.js?v=1',
  'js/scroll-memory.js?v=1', 'js/tab-memory.js?v=1', 'js/search-history.js?v=1', 'js/playlist-tools.js?v=5',
  'js/preload.js?v=4', 'js/audio-settings.js?v=1', 'js/audio-mix.js?v=1', 'js/player.js?v=30', 'js/ritmo.js?v=5', 'js/social-music.js?v=6', 'js/social.js?v=1',
  'js/wrapped-theme.js?v=1', 'js/wrapped-card.js?v=14', 'js/wrapped-stories.js?v=24', 'js/wrapped-admin.js?v=7',
  'js/listen-view.js?v=10', 'js/playlists-view.js?v=2', 'js/settings-view.js?v=7', 'js/app.js?v=29',
  'js/lyric-share.js?v=2', 'js/shell.js?v=6', 'icons/icon-180.png', 'icons/icon-192.png'
];
const STATIC = /\/(?:$|index\.html$|manifest\.webmanifest$|(?:css|js|icons|assets)\/)/;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE)
    .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith('sonaris-kv-ipad-') && key !== CACHE)
      .map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (request.method !== 'GET' || request.headers.has('range') || url.origin !== scope.origin ||
      !url.pathname.startsWith(scope.pathname)) return;
  // Navidrome o Listen pueden compartir dominio con la app: no se tocan.
  const path = url.pathname.slice(scope.pathname.length - 1);
  if (path.startsWith('/rest/') || path.startsWith('/listen/') || !STATIC.test(path)) return;
  event.respondWith(fetch(request, { cache: 'no-cache' }).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
    }
    return response;
  }).catch(() => caches.match(request).then((cached) => cached ||
    (request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
