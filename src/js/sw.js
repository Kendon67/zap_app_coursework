const cacheName = 'zap_pwa_v1';
const cacheFiles = [
    './',
    './index.html',
    './index.css',
    './index.js',
    './manifest.json',
    './images/'
];

// install sw & cache content
self.addEventListener('install', (e) => {
    e.waitUntil(
        caches.open(cacheName).then((cache) => {
            return cache.addAll(cacheFiles);
        })
    );
});

// fetch api response
self.addEventListener('fetch', (e) => {
    if (e.request.method !== "GET") {
        return;
    }

    if (e.request.url.includes('/api/api.php')) {
        e.respondWith(cacheAPI(e));
    } else{
        e.respondWith(caches.match(e.request).then((response) => {
            return response || fetch(e.request);
        }))
    }
});

// attempt response from online API, if fails, fallback to cached response
async function cacheAPI(e) {
    const cache = await caches.open(cacheName);
    const cachedResponse = await cache.match(e.request);
    try {
        const apiResponse = await fetch(e.request);

        if (apiResponse.ok) {
            await cache.put(e.request, apiResponse.clone());
            return apiResponse;
        } else {
            return cachedResponse;
        }
    } catch {
        return cachedResponse || Response.error();
    }
}