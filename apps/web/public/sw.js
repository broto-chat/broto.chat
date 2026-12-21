// Service worker só da casca (issue #475): guarda os arquivos estáticos do app (JS, CSS, fontes
// locais, ícones) para abrir rápido e dar o "instalar". Dados NUNCA passam por aqui: /api, o
// tempo real e qualquer pedido que não seja GET do mesmo domínio vão direto para a rede.
const VERSAO = 'casca-v4'
const CASCA = ['/', '/manifest.webmanifest', '/icones/icone-192.png', '/icones/icone-512.png']
// só arquivos estáticos entram no cache. Os de assets/ têm hash no nome (nunca mudam): cache primeiro.
// Os sem hash (o Broto e seus chapéus, ícones, manifesto) mudam a cada versão: rede primeiro, e o
// cache só serve sem rede. Antes eram cache primeiro e o app ficava com o Broto velho para sempre (#917).
const COM_HASH = /^\/assets\//
const SEM_HASH = /^\/(icones\/|chapeus\/|broto-pet\.js$|reacoes\.js$|chapeu3d\.js$|manifest\.webmanifest$)/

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

  // a página: rede primeiro (traz a versão nova); sem rede, a casca guardada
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

// Avisos (issue #1053): o servidor manda { titulo, texto, url, etiqueta }. O clique só abre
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
  const titulo = typeof d.titulo === 'string' && d.titulo ? d.titulo : 'broto.chat'
  e.waitUntil(
    self.registration.showNotification(titulo, {
      body: typeof d.texto === 'string' ? d.texto : '',
      icon: '/icones/icone-192.png',
      badge: '/icones/icone-192.png',
      tag: typeof d.etiqueta === 'string' ? d.etiqueta : undefined,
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
