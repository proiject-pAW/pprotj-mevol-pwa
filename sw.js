/**
 * ============================================================================
 * Service Worker - Simulador Académico de Pago Móvil
 * Archivo: sw.js
 * Estrategia: Cache-First con precacheo completo para operación 100% offline
 *             (Modo Avión en Safari de iOS y alojamiento en GitHub Pages).
 * ============================================================================
 */

'use strict';

const CACHE_NAME = 'pagomovil-v3';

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

// Fase de instalación: almacena todos los activos críticos en caché local
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(RECURSOS_PRECACHE))
      .then(() => self.skipWaiting())
  );
});

// Fase de activación: limpia cachés de versiones anteriores y toma control inmediato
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

// Interceptación de peticiones: estrategia Cache-First con fallback a red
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

  event.respondWith(
    caches.match(peticion, { ignoreSearch: true }).then((respuestaEnCache) => {
      if (respuestaEnCache) {
        return respuestaEnCache;
      }

      // En navegaciones offline hacia la raíz o subruta en GitHub Pages, servir index.html cacheado
      if (peticion.mode === 'navigate') {
        return caches.match('./index.html').then((indexCacheado) => {
          return indexCacheado || fetch(peticion);
        });
      }

      // Fallback a red almacenando nuevos recursos locales válidos
      return fetch(peticion).then((respuestaRed) => {
        if (!respuestaRed || respuestaRed.status !== 200 || respuestaRed.type !== 'basic') {
          return respuestaRed;
        }

        const copia = respuestaRed.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(peticion, copia);
        });
        return respuestaRed;
      });
    })
  );
});
