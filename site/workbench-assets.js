
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

const base = new URL(self.registration.scope);
const editor = new URL('chemical/new', base);
const assets = /^\/(?:assets|chem|js|libs|static)\//;
const bundle = /^\/(?:manifest\.json|nb_version\.json|[\w.-]+\.(?:js|css|ico))$/;

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.mode === 'navigate') {
    if (url.origin === editor.origin && url.pathname === editor.pathname) {
      event.respondWith(fetch(new URL('workbench.html', base)));
    }
    return;
  }
  if (url.origin !== base.origin || url.pathname.startsWith(base.pathname)) return;
  if (!assets.test(url.pathname) && !bundle.test(url.pathname)) return;
  const routed = new URL(url.pathname.slice(1) + url.search, base);
  event.respondWith(fetch(new Request(routed, request)));
});
