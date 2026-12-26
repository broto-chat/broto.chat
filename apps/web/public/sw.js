// Shell-only service worker (issue #475): keeps the app's static files (JS, CSS, local fonts,
// icons) so it opens fast and offers "install". Data NEVER goes through here: /api, real time
// and any request that is not a same-origin GET go straight to the network.
const VERSAO = 'shell-v5'
const CASCA = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']
// only static files enter the cache. Those under assets/ have a hash in the name (never change): cache first.
// Those without a hash (Broto and its hats, icons, manifest) change on every version: network first, and the
// cache only serves offline. They used to be cache first and the app kept the old Broto forever (#917).
const COM_HASH = /^\/assets\//
const SEM_HASH = /^\/(icons\/|chapeus\/|broto-pet\.js$|reacoes\.js$|chapeu3d\.js$|manifest\.webmanifest$)/

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(VERSAO)
      .then((c) => c.addAll(CASCA))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/.well-known/')) return

  // the page: network first (brings the new version); offline, the stored shell
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('/')))
    return
  }
  const guarda = (r) => {
    if (r.ok && r.type === 'basic') {
      const copia = r.clone()
      caches.open(VERSAO).then((c) => c.put(req, copia))
    }
    return r
  }
  if (COM_HASH.test(url.pathname)) {
    e.respondWith(caches.match(req).then((guardado) => guardado || fetch(req).then(guarda)))
    return
  }
  if (SEM_HASH.test(url.pathname)) {
    e.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then(guarda)
        .catch(() => caches.match(req)),
    )
  }
})

// Avisos (issue #1053): o servidor manda { titulo, texto, url, etiqueta, key }. O clique só abre
// endereço do mesmo domínio; qualquer outro vai para a raiz.
const urlDoAviso = (url) => {
  try {
    const u = new URL(typeof url === 'string' ? url : '/', self.location.origin)
    if (u.origin !== self.location.origin) return '/'
    const alvo = u.pathname + u.search + u.hash
    return alvo.startsWith('//') ? '/' : alvo
  } catch {
    return '/'
  }
}

self.addEventListener('push', (e) => {
  let d = {}
  try {
    d = e.data ? e.data.json() : {}
  } catch {
    d = {}
  }
  const title = typeof d.titulo === 'string' && d.titulo ? d.titulo : 'broto.chat'
  const key = typeof d.key === 'string' ? d.key : ''
  e.waitUntil(
    self.registration.showNotification(title, {
      body: typeof d.texto === 'string' ? d.texto : '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: key || (typeof d.etiqueta === 'string' ? d.etiqueta : undefined),
      renotify: key !== '',
      data: { url: urlDoAviso(d.url) },
    }),
  )
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const alvo = urlDoAviso(e.notification.data?.url)
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((abas) => {
      const aba = abas[0]
      if (aba) {
        if (alvo !== '/' && 'navigate' in aba) return aba.navigate(alvo).then((a) => (a || aba).focus())
        return aba.focus()
      }
      return self.clients.openWindow(alvo)
    }),
  )
})
