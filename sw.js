/* =====================================================================
 *  Service worker: guarda el juego en el dispositivo para jugar sin conexión.
 *  - Al instalarse descarga todo: código, motor, íconos, fuentes y las fotos
 *    que nombra config.js (no hay que mantener una lista a mano).
 *  - Con internet carga siempre la versión más reciente del código y la
 *    guarda; sin conexión usa la copia. Fotos y fuentes salen de la copia.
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

  // Código y páginas: primero internet (siempre la versión más reciente) y, sin conexión, la copia.
  // Fotos, íconos y fuentes: primero la copia, que no cambia.
  const primeroRed = propio && !/\.(?:jpe?g|png|webp|mp3)$/i.test(url.pathname);
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const buscar = () => cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    const red = () => (primeroRed ? fetch(req.url, { cache: 'no-cache' }) : fetch(req)).then((resp) => {
      if (resp && (resp.ok || resp.type === 'opaque')) cache.put(req, resp.clone());
      return resp;
    });
    if (primeroRed) {
      try {
        // Si la red tarda más de 4 s (señal débil), se usa la copia
        return await Promise.race([red(), new Promise((_, no) => setTimeout(no, 4000))]);
      } catch (err) {
        return (await buscar()) || new Response('', { status: 504, statusText: 'Sin conexión' });
      }
    }
    const guardada = await buscar();
    if (guardada) return guardada;
    try { return await red(); } catch (err) { return new Response('', { status: 504, statusText: 'Sin conexión' }); }
  })());
});
