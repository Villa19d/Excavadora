/* Conserva la interfaz instalable. Peticiones a la API y el token quedan fuera de la caché. */
const cacheName = 'excavadora-shell-v79-acceso-grabacion';
const paths = ['./gemelo.html', './css/twin.css', './js/twin-config.js', './js/twin-model.js', './js/twin-motion.js', './js/twin-sync.js', './js/twin-viewer.js', './js/twin-page.js', './js/twin-entry.js', './vendor/three/three.module.min.js', './vendor/three/three.core.min.js', './vendor/three/OrbitControls.js', './', './index.html', './monitor.html', './manifest.webmanifest', './config.js', './css/styles.css',
  './css/control-model.css', './css/control-mobile.css', './js/twin-landscape.js', './js/api.js', './js/connectivity.js', './js/database-status.js', './js/practice-control.js', './js/joystick.js', './js/app.js', './js/monitor.js', './js/assist.js', './js/assist-panel.js',
  './iniciar-sesion.html', './js/iniciar-sesion.js', './css/administracion.css', './js/control-tilt.js',
  './css/control-guides.css',
  './css/control-panel.css', './js/control-presentation.js',
  './grabacion.html',
  './js/control-entry.js', './js/control-recording.js',
  './css/monitor.css', './js/monitor-activity.js',
  './js/voice.js', './js/drive-controller.js', './assets/favicon/excavadora.svg',
  './assets/favicon/excavadora-192.png', './assets/favicon/excavadora-512.png',
  './css/recorrido.css', './js/recorrido.js', './assets/recorrido-970.webp',
  './css/landing.css', './js/landing.js', './js/landing-scene.js', './assets/excavadora-silueta.svg',
  './assets/excavadora-970.webp', './assets/linkedin-in.png', './assets/github-mark.png'];
const urls = paths.map(path => new URL(path, self.registration.scope).href);
self.addEventListener('install', event => event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(urls))));
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('excavadora-shell-') && key !== cacheName).map(key => caches.delete(key)))));
});
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !urls.includes(request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone()).catch(() => {});
      return response;
    } catch {
      return (await cache.match(request)) || Response.error();
    }
  })());
});
