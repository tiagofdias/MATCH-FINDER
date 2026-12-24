/**
 * Keeps the last version of the site and its data on the device, so it opens without internet.
 * Online, pages and data always come from the network first: nobody sees an old list by accident.
 */
const SHELL = 'matchfinder-shell-v1';
const DATA = 'matchfinder-data-v1';
const root = new URL('./', self.location).href;

/** Store the page with the exact scripts, styles and Latin fonts it uses; drop older ones. */
async function saveShell(response) {
  const cache = await caches.open(SHELL);
  const html = await response.clone().text();
  const urls = [...html.matchAll(/(?:src|href)="(\.\/(?:assets\/|icon|manifest|apple)[^"]+)"/g)].map(m => new URL(m[1], root).href);
  for (const url of urls.filter(u => !/\.png$/.test(u))) if (!await cache.match(url)) await cache.add(url);
  for (const url of urls.filter(u => u.endsWith('.css'))) {
    const css = await (await cache.match(url)).text();
    for (const m of css.matchAll(/url\(["']?([^"')]+latin-[^"')]+\.woff2)/g)) {
      const font = new URL(m[1], url).href;
      if (/latin-ext/.test(font)) continue;
      urls.push(font);
      if (!await cache.match(font)) await cache.add(font);
    }
  }
  await cache.put(root, response);
  const keep = new Set([root, ...urls]);
  for (const request of await cache.keys()) if (!keep.has(request.url)) await cache.delete(request);
}

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(fetch(root, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(r.status); return saveShell(r); }));
});
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('matchfinder-') && key !== SHELL && key !== DATA) await caches.delete(key);
  await self.clients.claim();
})()));

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || !url.href.startsWith(root)) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => {
      if (response.ok && (url.pathname === new URL(root).pathname || url.pathname.endsWith('/index.html'))) event.waitUntil(saveShell(response.clone()).catch(() => {}));
      return response;
    }).catch(async () => (await caches.match(root)) || Response.error()));
  } else if (/\/(matches|news|newspapers)\.json$/.test(url.pathname)) {
    const key = url.origin + url.pathname; // The site adds ?t=… to skip other caches.
    event.respondWith(fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(DATA).then(cache => cache.put(key, copy)));
      }
      return response;
    }).catch(async () => {
      const saved = await caches.match(key);
      if (!saved) return Response.error();
      const headers = new Headers(saved.headers);
      headers.set('X-Saved-Copy', '1'); // Lets the page say that this list may be old.
      return new Response(saved.body, { status: 200, headers });
    }));
  } else if (url.pathname.includes('/assets/')) {
    event.respondWith(caches.match(request).then(hit => hit || fetch(request)));
  }
});
