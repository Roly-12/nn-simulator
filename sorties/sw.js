/* Nos sorties — fonctionnement hors ligne.
   Les fichiers de l'application sont gardés en cache : elle s'ouvre même sans connexion.
   Changer VERSION à chaque mise à jour des fichiers pour que les téléphones la reçoivent. */
var VERSION = 'nos-sorties-v4';
var FILES = [
  './',
  'index.html',
  'style.css?v=4',
  'config.js?v=4',
  'vendor/supabase-2.119.2.js',
  'core.js?v=4',
  'sync.js?v=4',
  'media.js?v=4',
  'lock.js?v=4',
  'app.js?v=4',
  'manifest.webmanifest',
  'icons/favicon-48.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(caches.open(VERSION).then(function (cache) { return cache.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('nos-sorties-') === 0 && k !== VERSION; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  // Page : réseau d'abord (pour recevoir les mises à jour), cache si pas de connexion.
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).then(function (res) {
      var copy = res.clone();
      caches.open(VERSION).then(function (c) { c.put('index.html', copy); });
      return res;
    })['catch'](function () {
      return caches.match('index.html').then(function (r) { return r || caches.match('./'); });
    }));
    return;
  }

  // Autres fichiers : cache d'abord (ils sont versionnés), sinon réseau.
  event.respondWith(caches.match(req).then(function (cached) {
    return cached || fetch(req).then(function (res) {
      if (res.ok) { var copy = res.clone(); caches.open(VERSION).then(function (c) { c.put(req, copy); }); }
      return res;
    });
  }));
});

// Toucher une notification ouvre (ou ramène) l'application.
self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then(function (list) {
    for (var i = 0; i < list.length; i++) if (list[i].focus) return list[i].focus();
    return self.clients.openWindow('./');
  }));
});
