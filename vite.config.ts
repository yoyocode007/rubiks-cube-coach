import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

function collectFiles(dir: string, root: string): string[] {
  const results: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) {
      results.push(...collectFiles(full, root))
    } else {
      const rel = relative(root, full).split(sep).join('/')
      if (rel === 'sw.js' || rel.endsWith('.map') || rel.endsWith('.mp4')) continue
      results.push(rel)
    }
  }
  return results.sort()
}

function offlineServiceWorkerPlugin(): Plugin {
  let outDir = 'dist'
  return {
    name: 'offline-service-worker-precache',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir
    },
    closeBundle() {
      const files = collectFiles(outDir, outDir)
      const hash = createHash('sha256')
      for (const file of files) {
        hash.update(file)
        hash.update(readFileSync(join(outDir, file)))
      }
      const version = hash.digest('hex').slice(0, 10)
      const precachePaths = ['./', ...files.map((f) => `./${f}`)]

      const swCode = `/* Cube Buddy Offline Service Worker - auto-generated at build time */
const CACHE_NAME = 'cube-buddy-${version}';
const PRECACHE_PATHS = ${JSON.stringify(precachePaths, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      const urls = PRECACHE_PATHS.map((p) => new URL(p, self.registration.scope).toString());
      return cache.addAll(urls);
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('cube-buddy-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Let browser handle video & HTTP Range requests natively (required for iPad Safari 206 streaming/seeking)
  if (url.pathname.endsWith('.mp4') || req.headers.has('range')) return;

  const matchOpts = { ignoreSearch: true, ignoreVary: true };
  const cleanUrl = new URL(url.pathname, self.location.origin).toString();

  if (req.mode === 'navigate') {
    if (url.pathname.endsWith('.pdf')) {
      event.respondWith(
        fetch(req)
          .then((response) => {
            if (response && response.status === 200 && response.type === 'basic') {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(cleanUrl, clone));
            }
            return response;
          })
          .catch(() => caches.match(cleanUrl, matchOpts))
      );
      return;
    }

    event.respondWith(
      fetch(req)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) =>
              cache.put(new URL('./index.html', self.registration.scope).toString(), clone)
            );
          }
          return response;
        })
        .catch(() =>
          caches
            .match(new URL('./index.html', self.registration.scope).toString(), matchOpts)
            .then((cached) => cached || caches.match(new URL('./', self.registration.scope).toString(), matchOpts))
        )
    );
    return;
  }

  event.respondWith(
    caches
      .match(req, matchOpts)
      .then((cached) => cached || caches.match(cleanUrl, matchOpts))
      .then((cached) => {
        if (cached) return cached;
        return fetch(req).then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(cleanUrl, clone));
          }
          return response;
        });
      })
  );
});
`
      writeFileSync(join(outDir, 'sw.js'), swCode, 'utf8')
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), offlineServiceWorkerPlugin()],
  build: {
    target: 'es2020',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) {
            return 'three-engine'
          }
          if (id.includes('node_modules/react')) {
            return 'react-vendor'
          }
        },
      },
    },
  },
})
