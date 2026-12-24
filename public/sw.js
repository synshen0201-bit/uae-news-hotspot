// UAE Monitor Service Worker：离线时至少打开应用外壳；联网时优先获取最新静态数据。
const CACHE_VERSION = 'uae-monitor-shell-v16';
const SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css?v=16',
  './app.js?v=16',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_VERSION).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function networkFirstData(request) {
  const cache = await caches.open(CACHE_VERSION);
  const cacheKey = new URL(request.url);
  cacheKey.search = '';
  try {
    const response = await fetch(request, { cache: 'no-store' });
    if (response && response.ok) await cache.put(cacheKey.toString(), response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(cacheKey.toString());
    if (cached) return cached;
    throw error;
  }
}

async function networkFirst(request, fallbackUrl = null) {
  const cache = await caches.open(CACHE_VERSION);
  try {
    const response = await fetch(request, { cache: 'no-store' });
    if (response && response.ok) await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (fallbackUrl) {
      const fallback = await cache.match(fallbackUrl);
      if (fallback) return fallback;
    }
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return;
  if (/\/data\/(?:latest|history)\.json$/.test(url.pathname)) {
    event.respondWith(networkFirstData(request));
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, './index.html'));
    return;
  }
  event.respondWith(networkFirst(request));
});
