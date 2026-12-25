import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

function load() {
  const listeners: Record<string, (e: unknown) => void> = {}
  const shown: { titulo: string; o: Record<string, unknown> }[] = []
  const openings: string[] = []
  const self = {
    location: { origin: 'https://broto.exemplo' },
    addEventListener: (n: string, f: (e: unknown) => void) => {
      listeners[n] = f
    },
    registration: {
      showNotification: (title: string, o: Record<string, unknown>) => {
        shown.push({ titulo: title, o })
        return Promise.resolve()
      },
    },
    clients: {
      matchAll: () => Promise.resolve([]),
      openWindow: (u: string) => {
        openings.push(u)
        return Promise.resolve(null)
      },
    },
  }
  runInNewContext(readFileSync(`${import.meta.dir}/../../public/sw.js`, 'utf8'), { self, URL, caches: {} })
  return { ouvintes: listeners, mostradas: shown, aberturas: openings }
}

const push = (listeners: Record<string, (e: unknown) => void>, json: unknown) => {
  const waits: Promise<unknown>[] = []
  listeners.push?.({ data: { json: () => json }, waitUntil: (p: Promise<unknown>) => waits.push(p) })
  return Promise.all(waits)
}
const click = async (listeners: Record<string, (e: unknown) => void>, url: unknown) => {
  const waits: Promise<unknown>[] = []
  listeners.notificationclick?.({
    notification: { close: () => {}, data: { url } },
    waitUntil: (p: Promise<unknown>) => waits.push(p),
  })
  await Promise.all(waits)
}

test('push shows title, body and icon', async () => {
  const { ouvintes, mostradas } = load()
  await push(ouvintes, {
    titulo: 'Approval',
    texto: 'Davi asks for your ok',
    url: '/caixa',
    etiqueta: 'a1',
  })
  expect(mostradas[0]?.titulo).toBe('Approval')
  expect(mostradas[0]?.o.body).toBe('Davi asks for your ok')
  expect(mostradas[0]?.o.icon).toBe('/icons/icon-192.png')
  expect((mostradas[0]?.o.data as { url: string } | undefined)?.url).toBe('/caixa')
})

test('click opens a relative path and same origin', async () => {
  const a = load()
  await click(a.ouvintes, '/caixa?x=1')
  expect(a.aberturas).toEqual(['/caixa?x=1'])
  const b = load()
  await click(b.ouvintes, 'https://broto.exemplo/trabalho')
  expect(b.aberturas).toEqual(['/trabalho'])
})

test('click with another domain or junk opens the root', async () => {
  for (const url of ['https://mal.exemplo/x', '//mal.exemplo/x', 'javascript:alert(1)', undefined, 7]) {
    const { ouvintes, aberturas } = load()
    await click(ouvintes, url)
    expect(aberturas).toEqual(['/'])
  }
})

test('path that becomes //other-domain opens the root', async () => {
  for (const url of ['/.//mal.exemplo/x', '/a/..//mal.exemplo']) {
    const { ouvintes, aberturas } = load()
    await click(ouvintes, url)
    expect(aberturas).toEqual(['/'])
  }
})

test('each ok request keeps its own notice and a new mention rings again', async () => {
  const { ouvintes, mostradas } = load()
  await push(ouvintes, { etiqueta: 'aprovacoes', key: 'aprovacoes:a1' })
  await push(ouvintes, { etiqueta: 'aprovacoes', key: 'aprovacoes:a2' })
  await push(ouvintes, { etiqueta: 'mencoes', key: 'mencoes:c1' })
  expect(mostradas.map((m) => m.o.tag)).toEqual(['aprovacoes:a1', 'aprovacoes:a2', 'mencoes:c1'])
  expect(mostradas.map((m) => m.o.renotify)).toEqual([true, true, true])
})

test('a notice without its own key still replaces by kind, in silence', async () => {
  const { ouvintes, mostradas } = load()
  await push(ouvintes, { etiqueta: 'falhas' })
  await push(ouvintes, {})
  expect(mostradas.map((m) => [m.o.tag, m.o.renotify])).toEqual([
    ['falhas', false],
    [undefined, false],
  ])
})
