/* Sal App — service worker (funcionamento sem internet)
   - Páginas: busca a versão mais nova na internet; sem internet, usa a guardada.
   - Ícones e manifesto: guardados no aparelho, atualizados em segundo plano.
   - Fontes do Google Fonts: guardadas na primeira vez que são usadas.
   - Google Drive e login do Google: nunca são guardados (sempre direto na internet).
   Ao publicar uma versão que mude este arquivo, troque o número em VERSION. */
const VERSION = '1.17';
const CORE = 'core-' + VERSION;
const FONTS = 'fonts-v1';
const PRECACHE = [
  './', './index.html', './inicio.html', './embed.js', './ajuda.html', './privacidade.html', './novidades.html', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png', './icons/favicon-32.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CORE).then(c => c.addAll(PRECACHE)));
  // Não ativa sozinho: a página mostra "Nova versão disponível" e o usuário decide.
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('core-') && k !== CORE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', e => { if (e.data === 'skipWaiting') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Fontes do Google: guarda na primeira vez (para aparecerem sem internet)
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }

  // Qualquer outro endereço de fora (Google Drive, login, etc.): não interfere
  if (url.origin !== self.location.origin) return;

  // Páginas: internet primeiro, cópia guardada se estiver sem internet
  if (req.mode === 'navigate' || req.destination === 'document' || req.destination === 'iframe' || /\.html$|\/embed\.js$/.test(url.pathname)) {
    // no-cache: confere com o servidor se há versão nova (não usa a cópia do navegador)
    const fresh = req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(req, { cache: 'no-cache' });
    e.respondWith(
      fresh.then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CORE).then(c => c.put(url.origin + url.pathname, copy)); }
        return res;
      }).catch(async () =>
        (await caches.match(req, { ignoreSearch: true })) || (await caches.match('./index.html')) || (await caches.match('./'))
      )
    );
    return;
  }

  // Demais arquivos do site: usa a cópia guardada e atualiza em segundo plano
  e.respondWith(caches.match(req).then(hit => {
    const net = fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CORE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => hit);
    return hit || net;
  }));
});
