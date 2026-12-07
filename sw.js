/* VoxelCraft service worker - basic offline support */
const CACHE = 'voxelcraft-v3';
const PRECACHE = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './vendor/three.module.js',
  './src/main.js',
  './src/audio.js',
  './src/blocks.js',
  './src/chunk.js',
  './src/config.js',
  './src/entities.js',
  './src/interaction.js',
  './src/inventory.js',
  './src/materials.js',
  './src/mesher.js',
  './src/noise.js',
  './src/particles.js',
  './src/physics.js',
  './src/player.js',
  './src/save.js',
  './src/sky.js',
  './src/terrain.js',
  './src/textures.js',
  './src/ui.js',
  './src/utils.js',
  './src/world.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigation: network-first, fall back to cached index
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put('./index.html', copy));
        return res;
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Assets: network-first, fall back to cache (avoids stale app on phones)
  event.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});
