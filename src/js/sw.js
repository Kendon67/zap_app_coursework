const cacheName = 'zap_pwa_v1';
const cacheFiles = [
    './',
    './index.html',
    './index.css',
    './index.js',
    // './manifest.webmanifest'
];

// install sw & cache content
self.addEventListener('install', (e) => {
    e.waitUntil(
        caches.open(cacheName).then((cache) => {
            return cache.addAll(cacheFiles);
        })
    );
});

// caches api for the get sightings and displays when offline
self.addEventListener('fetch', (e) => {
    if (e.request.url.includes('/api/api.php') &&e.request.method === 'GET') {
        e.respondWith(
            fetch(e.request).then((response) => {
                if (response.ok) {
                    const responseToCache = response.clone();
                    caches.open(cacheName).then((cache) => {
                        cache.put(e.request, responseToCache);
                    });
                }
                return response;
            }).catch(() => {
                return caches.match(e.request);
            })
        );
        return;
    }

    // serve cache content
    e.respondWith(
        caches.match(e.request).then((response) => {
            return response || fetch(e.request);
        })
    );
});