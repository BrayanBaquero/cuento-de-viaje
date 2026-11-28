/* =====================================================================
 *  Service worker: guarda el juego en el dispositivo para jugar sin conexión.
 *  - Al instalarse descarga todo: código, motor, íconos, fuentes y las fotos
 *    que nombra config.js (no hay que mantener una lista a mano).
 *  - Después responde desde la copia guardada y, si hay internet, la
 *    actualiza en segundo plano: los cambios llegan la siguiente vez que
 *    se abre el juego.
 * ===================================================================== */
const CACHE = 'cuento-de-viaje';
const BASICOS = [
  './', 'index.html', 'config.js', 'arte.js', 'game.js', 'vendor/phaser.min.js',
  'manifest.webmanifest', 'assets/icono-192.png', 'assets/icono-512.png', 'assets/icono-180.png',
];
const FUENTES = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,600;1,700&family=Nunito:wght@400;600;700;800&display=swap';

async function guardarTodo() {
  const cache = await caches.open(CACHE);
  await cache.addAll(BASICOS);
  // Fotos: las rutas que aparecen en config.js
  const config = await (await fetch('config.js', { cache: 'no-cache' })).text();
  const fotos = [...new Set(config.match(/assets\/[\w\-./]+\.(?:jpe?g|png|webp|mp3)/gi) || [])];
  await Promise.all(fotos.map((f) => cache.add(f).catch(() => { /* foto que no existe: el juego dibuja un marco */ })));
  // Fuentes: la hoja de estilos y los archivos de letra que nombra
  try {
    const hoja = await fetch(FUENTES);
    const css = await hoja.clone().text();
    await cache.put(FUENTES, hoja);
    const letras = [...new Set(css.match(/https:\/\/fonts\.gstatic\.com\/[^)'"\s]+/g) || [])];
    await Promise.all(letras.map((u) => cache.add(u).catch(() => {})));
  } catch (e) { /* sin fuentes se usan las del sistema */ }
}

self.addEventListener('install', (e) => {
  e.waitUntil(guardarTodo().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const propio = url.origin === self.location.origin;
  const fuente = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!propio && !fuente) return;

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Las páginas se buscan sin los parámetros (?reset, ?etapa=…)
    const guardada = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    const red = fetch(req).then((resp) => {
      if (resp && (resp.ok || resp.type === 'opaque')) cache.put(req, resp.clone());
      return resp;
    }).catch(() => null);
    if (guardada) {
      e.waitUntil(red); // actualiza en segundo plano
      return guardada;
    }
    const resp = await red;
    return resp || new Response('', { status: 504, statusText: 'Sin conexión' });
  })());
});
