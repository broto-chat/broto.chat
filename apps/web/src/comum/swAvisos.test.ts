import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

function carrega() {
  const ouvintes: Record<string, (e: unknown) => void> = {}
  const mostradas: { titulo: string; o: Record<string, unknown> }[] = []
  const aberturas: string[] = []
  const self = {
    location: { origin: 'https://broto.exemplo' },
    addEventListener: (n: string, f: (e: unknown) => void) => {
      ouvintes[n] = f
    },
    registration: {
      showNotification: (titulo: string, o: Record<string, unknown>) => {
        mostradas.push({ titulo, o })
        return Promise.resolve()
      },
    },
    clients: {
      matchAll: () => Promise.resolve([]),
      openWindow: (u: string) => {
        aberturas.push(u)
        return Promise.resolve(null)
      },
    },
  }
  runInNewContext(readFileSync(`${import.meta.dir}/../../public/sw.js`, 'utf8'), { self, URL, caches: {} })
  return { ouvintes, mostradas, aberturas }
}

const empurra = (ouvintes: Record<string, (e: unknown) => void>, json: unknown) => {
  const esperas: Promise<unknown>[] = []
  ouvintes.push?.({ data: { json: () => json }, waitUntil: (p: Promise<unknown>) => esperas.push(p) })
  return Promise.all(esperas)
}
const clica = async (ouvintes: Record<string, (e: unknown) => void>, url: unknown) => {
  const esperas: Promise<unknown>[] = []
  ouvintes.notificationclick?.({
    notification: { close: () => {}, data: { url } },
    waitUntil: (p: Promise<unknown>) => esperas.push(p),
  })
  await Promise.all(esperas)
}

test('push shows title, body and icon', async () => {
  const { ouvintes, mostradas } = carrega()
  await empurra(ouvintes, {
    titulo: 'Approval',
    texto: 'Davi asks for your ok',
    url: '/caixa',
    etiqueta: 'a1',
  })
  expect(mostradas[0]?.titulo).toBe('Approval')
  expect(mostradas[0]?.o.body).toBe('Davi asks for your ok')
  expect(mostradas[0]?.o.icon).toBe('/icones/icone-192.png')
  expect((mostradas[0]?.o.data as { url: string } | undefined)?.url).toBe('/caixa')
})

test('click opens a relative path and same origin', async () => {
  const a = carrega()
  await clica(a.ouvintes, '/caixa?x=1')
  expect(a.aberturas).toEqual(['/caixa?x=1'])
  const b = carrega()
  await clica(b.ouvintes, 'https://broto.exemplo/trabalho')
  expect(b.aberturas).toEqual(['/trabalho'])
})

test('click with another domain or junk opens the root', async () => {
  for (const url of ['https://mal.exemplo/x', '//mal.exemplo/x', 'javascript:alert(1)', undefined, 7]) {
    const { ouvintes, aberturas } = carrega()
    await clica(ouvintes, url)
    expect(aberturas).toEqual(['/'])
  }
})

test('path that becomes //other-domain opens the root', async () => {
  for (const url of ['/.//mal.exemplo/x', '/a/..//mal.exemplo']) {
    const { ouvintes, aberturas } = carrega()
    await clica(ouvintes, url)
    expect(aberturas).toEqual(['/'])
  }
})
