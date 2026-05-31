const CACHE_NAME = 'cardiac-sim-v1'
const RUNTIME_CACHE = 'cardiac-sim-runtime'

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon.ico',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_URLS).catch((error) => {
        console.warn('Pre-cache failed:', error)
        return Promise.resolve()
      })
    })
  )
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME && name !== RUNTIME_CACHE)
          .map((name) => caches.delete(name))
      )
    })
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const request = event.request

  if (request.method !== 'GET') {
    return
  }

  const url = new URL(request.url)

  if (url.origin !== self.location.origin) {
    return
  }

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const responseToCache = response.clone()
          caches.open(RUNTIME_CACHE).then((cache) => {
            cache.put(request, responseToCache)
          })
          return response
        })
        .catch(() => {
          return caches.match(request).then((cachedResponse) => {
            if (cachedResponse) {
              return cachedResponse
            }
            return new Response(
              JSON.stringify({ success: false, error: 'Network unavailable' }),
              {
                headers: { 'Content-Type': 'application/json' },
                status: 503,
              }
            )
          })
        })
    )
    return
  }

  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse
      }

      return fetch(request)
        .then((response) => {
          if (
            response.status === 200 &&
            (response.type === 'basic' || response.type === 'cors')
          ) {
            const responseToCache = response.clone()
            caches.open(RUNTIME_CACHE).then((cache) => {
              cache.put(request, responseToCache)
            })
          }
          return response
        })
        .catch(() => {
          if (request.mode === 'navigate') {
            return caches.match('/index.html')
          }
          return new Response('Offline', { status: 503 })
        })
    })
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') {
    self.skipWaiting()
  }
})

self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-simulations') {
    event.waitUntil(syncPendingSimulations())
  }
})

async function syncPendingSimulations() {
  const db = await openDatabase()
  const pendingData = await getPendingSimulations(db)

  for (const simulation of pendingData) {
    try {
      await fetch('/api/cardiac/snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(simulation),
      })
      await markSimulationSynced(db, simulation.id)
    } catch (error) {
      console.error('Sync failed:', error)
    }
  }
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('cardiac-sim-db', 1)
    
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
    
    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result
      if (!db.objectStoreNames.contains('pending-simulations')) {
        const store = db.createObjectStore('pending-simulations', {
          keyPath: 'id',
          autoIncrement: true,
        })
        store.createIndex('synced', 'synced', { unique: false })
      }
    }
  })
}

function getPendingSimulations(db: IDBDatabase) {
  return new Promise((resolve) => {
    const transaction = db.transaction('pending-simulations', 'readonly')
    const store = transaction.objectStore('pending-simulations')
    const index = store.index('synced')
    const request = index.getAll(false)
    request.onsuccess = () => resolve(request.result || [])
  })
}

function markSimulationSynced(db: IDBDatabase, id: number) {
  return new Promise((resolve) => {
    const transaction = db.transaction('pending-simulations', 'readwrite')
    const store = transaction.objectStore('pending-simulations')
    const request = store.get(id)
    request.onsuccess = () => {
      const record = request.result
      if (record) {
        record.synced = true
        store.put(record)
      }
      resolve(true)
    }
  })
}
