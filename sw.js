/**
 * ============================================================================
 * Service Worker - Simulador Académico de Pago Móvil
 * Archivo: sw.js
 * Estrategia: Cache-First estricta con precacheo completo para operación 100%
 *             offline (Modo Avión permanente en iPhone/Safari y GitHub Pages).
 * ============================================================================
 */

'use strict';

const CACHE_NAME = 'pagomovil-v5';

// Lista obligatoria de recursos locales con rutas 100% relativas (./)
const RECURSOS_PRECACHE = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './comprobante-base.jpg',
  './fonts/montserrat-latin.woff2',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

// Fase de instalación: precachea obligatoriamente todos los activos locales y activa al instante
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) =>
        cache.addAll(
          RECURSOS_PRECACHE.map((ruta) => new Request(ruta, { cache: 'reload' }))
        ).catch(() => cache.addAll(RECURSOS_PRECACHE))
      )
      .then(() => self.skipWaiting())
  );
});

// Fase de activación: elimina cachés antiguos y reclama inmediatamente todos los clientes
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((nombresCaches) =>
        Promise.all(
          nombresCaches
            .filter((nombre) => nombre !== CACHE_NAME)
            .map((nombreAntiguo) => caches.delete(nombreAntiguo))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Interceptación de peticiones: estrategia Cache-First estricta sin bloqueo por mala señal
self.addEventListener('fetch', (event) => {
  const peticion = event.request;

  // Solo interceptar peticiones GET del mismo origen
  if (peticion.method !== 'GET') {
    return;
  }

  const url = new URL(peticion.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  // No cachear el propio script del Service Worker para permitir actualizaciones limpias
  if (url.pathname.endsWith('/sw.js')) {
    return;
  }

  const esNavegacion = peticion.mode === 'navigate' || peticion.destination === 'document';

  event.respondWith(
    caches.match(peticion, { ignoreSearch: true }).then((respuestaEnCache) => {
      // 1. Estrategia Cache-First estricta: devolver al instante sin tocar la red
      if (respuestaEnCache) {
        return respuestaEnCache;
      }

      // 2. En navegaciones offline o subrutas, priorizar ./index.html desde caché
      if (esNavegacion) {
        return caches.match('./index.html', { ignoreSearch: true })
          .then((indexCacheado) => indexCacheado || caches.match('./', { ignoreSearch: true }))
          .then((appShell) => {
            if (appShell) {
              return appShell;
            }
            return fetch(peticion)
              .then((respuestaRed) => {
                if (
                  respuestaRed &&
                  respuestaRed.status === 200 &&
                  (respuestaRed.type === 'basic' || respuestaRed.type === 'default')
                ) {
                  const copia = respuestaRed.clone();
                  caches.open(CACHE_NAME)
                    .then((cache) => cache.put(peticion, copia))
                    .catch(() => {});
                }
                return respuestaRed;
              })
              .catch(() =>
                caches.match('./index.html', { ignoreSearch: true })
                  .then((fallback) => fallback || caches.match('./', { ignoreSearch: true }))
                  .then((respaldoFinal) => respaldoFinal || Response.error())
              );
          });
      }

      // 3. Si un activo local no estaba en caché, intentar red y almacenarlo de forma segura
      return fetch(peticion)
        .then((respuestaRed) => {
          if (
            respuestaRed &&
            respuestaRed.status === 200 &&
            (respuestaRed.type === 'basic' || respuestaRed.type === 'default')
          ) {
            const copia = respuestaRed.clone();
            caches.open(CACHE_NAME)
              .then((cache) => cache.put(peticion, copia))
              .catch(() => {});
          }
          return respuestaRed;
        })
        .catch(() => Response.error());
    })
  );
});
