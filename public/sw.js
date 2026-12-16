// Minimal high-performance Service Worker for MyBookshelf PWA
const CACHE_NAME = 'mybookshelf-cache-v1'
const PRECACHE_URLS = [
    '/',
    '/dashboard',
    '/manifest.webmanifest',
]

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return cache.addAll(PRECACHE_URLS)
        }).then(() => self.skipWaiting())
    )
})

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
            )
        }).then(() => self.clients.claim())
    )
})

self.addEventListener('fetch', (event) => {
    // Only cache GET requests
    if (event.request.method !== 'GET') return

    // Don't intercept API or Supabase auth calls
    const url = new URL(event.request.url)
    if (url.pathname.startsWith('/api') || url.hostname.includes('supabase.co')) {
        return
    }

    event.respondWith(
        fetch(event.request)
            .then((response) => {
                // If good network response, clone and update cache
                if (response.status === 200) {
                    const responseClone = response.clone()
                    caches.open(CACHE_NAME).then((cache) => {
                        cache.put(event.request, responseClone)
                    })
                }
                return response
            })
            .catch(() => {
                // Fallback to cache if offline
                return caches.match(event.request).then((cachedResponse) => {
                    return cachedResponse || caches.match('/')
                })
            })
    )
})
