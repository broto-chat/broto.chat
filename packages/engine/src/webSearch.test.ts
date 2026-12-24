/** ADR 0074: busca na web e imagens da web. Sem rede: o fetch e o DNS são trocados. */

import { describe, expect, test } from 'bun:test'
import { temporaryFolder } from '@broto/types/temporary'
import { downloadImage, imageFormat, readDuckDuckGoPage, webSearch } from './webSearch'

const DDG_PAGE = `
<div class="result results_links results_links_deep web-result ">
  <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fbun.sh%2Fdocs&amp;rut=x">Bun &amp; <b>docs</b></a>
  <a class="result__snippet" href="x">A runtime <b>rápida</b> para JavaScript.</a>
</div>
<div class="result result--ad results_links">
  <a class="result__a" href="https://duckduckgo.com/y.js?ad=1">Anúncio</a>
</div>
<div class="result results_links">
  <a class="result__a" href="https://example.com/a">Exemplo</a>
</div>`

const resolve = async (h: string) => (h === 'searx.interno' ? ['10.0.0.9'] : ['93.184.216.34'])

describe('readDuckDuckGoPage', () => {
  test('strips the real address from the exit link, skips ads and cleans the HTML', () => {
    expect(readDuckDuckGoPage(DDG_PAGE)).toEqual([
      { titulo: 'Bun & docs', url: 'https://bun.sh/docs', trecho: 'A runtime rápida para JavaScript.' },
      { titulo: 'Exemplo', url: 'https://example.com/a', trecho: '' },
    ])
  })
})

describe('webSearch', () => {
  test('with no key or SearXNG, goes through DuckDuckGo', async () => {
    const requests: string[] = []
    const r = await webSearch('bun docs', {
      rede: {
        resolver: resolve,
        fetch: (async (u: string) => {
          requests.push(u)
          return new Response(DDG_PAGE, { headers: { 'content-type': 'text/html' } })
        }) as unknown as typeof fetch,
      },
    })
    expect(r.motor).toBe('DuckDuckGo')
    expect(r.achados).toHaveLength(2)
    expect(requests[0]).toStartWith('https://html.duckduckgo.com/html/?q=bun%20docs')
  })

  test("Brave fails, the team's SearXNG (even on the internal network) answers", async () => {
    const requests: string[] = []
    const r = await webSearch('preço', {
      braveKey: 'chave',
      searxngUrl: 'http://searx.interno:8080/',
      limite: 1,
      rede: {
        resolver: resolve,
        fetch: (async (u: string) => {
          requests.push(u)
          if (new URL(u).hostname === 'api.search.brave.com') return new Response('limite', { status: 429 })
          return Response.json({
            results: [
              { title: 'Um', url: 'https://um.com', content: 'primeiro' },
              { title: 'Dois', url: 'https://dois.com' },
            ],
          })
        }) as unknown as typeof fetch,
      },
    })
    expect(r).toEqual({
      motor: 'SearXNG',
      achados: [{ titulo: 'Um', url: 'https://um.com', trecho: 'primeiro' }],
    })
    expect(requests[0]).toContain('api.search.brave.com')
    expect(requests[1]).toBe('http://searx.interno:8080/search?q=pre%C3%A7o&format=json')
  })

  test("an internal network that is not the team's SearXNG stays closed", async () => {
    await expect(
      webSearch('x', {
        searxngUrl: 'http://searx.interno:8080',
        rede: {
          resolver: async () => ['10.0.0.1'],
          fetch: (async () => new Response('')) as unknown as typeof fetch,
        },
      }),
    ).rejects.toThrow('a busca falhou')
  })
})

describe('web images', () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0])
  test('the format comes from the bytes, not the name', () => {
    expect(imageFormat(PNG)).toBe('png')
    expect(imageFormat(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg')
    expect(imageFormat(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull()
  })
  test('only https, and a page in place of an image is refused', async () => {
    const network = {
      resolver: resolve,
      fetch: (async (u: string) =>
        u.endsWith('.png') ? new Response(PNG) : new Response('<html>oi</html>')) as unknown as typeof fetch,
    }
    expect((await downloadImage('https://site.com/a.png', network)).formato).toBe('png')
    await expect(downloadImage('http://site.com/a.png', network)).rejects.toThrow('https')
    await expect(downloadImage('https://site.com/pagina', network)).rejects.toThrow('not an image')
  })
  test('an image over 8 MB is refused, by the header or by the bytes', async () => {
    const large = new Uint8Array(8 * 1024 * 1024 + 1)
    large.set(PNG)
    const byThe = (r: () => Response) => ({
      resolver: resolve,
      fetch: (async () => r()) as unknown as typeof fetch,
    })
    const header = byThe(() => new Response(PNG, { headers: { 'content-length': String(large.length) } }))
    await expect(downloadImage('https://site.com/a.png', header)).rejects.toThrow('8 MB')
    const inParts = () =>
      new ReadableStream({
        start(c) {
          c.enqueue(large)
          c.close()
        },
      })
    const bytes = byThe(() => new Response(inParts()))
    await expect(downloadImage('https://site.com/a.png', bytes)).rejects.toThrow('8 MB')
  })
})

describe('ferramentas', () => {
  test('mostrar_imagens copies to the folder, delivers in the reply and says what failed', async () => {
    const { TOOLS: FERRAMENTAS } = await import('./tools')
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const f = FERRAMENTAS.find((x) => x.nome === 'mostrar_imagens')
    if (!f) throw new Error('sem a ferramenta')
    const folder = temporaryFolder('broto-img-')
    const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2])
    const parts: unknown[] = []
    const ctx = {
      pasta: folder,
      partes: parts,
      agente: { id: 'a1', workspaceId: 'w1' },
      execucao: { id: 'e-img' },
      avisa: () => {},
      db: {
        createDelivery: (d: Record<string, unknown>) => ({ id: 'en1', ...d }),
        workspace: () => undefined,
      },
      rede: {
        resolver: resolve,
        fetch: (async (u: string) =>
          u.endsWith('.png') ? new Response(PNG) : new Response('<html/>')) as unknown as typeof fetch,
      },
    }
    // biome-ignore lint/suspicious/noExplicitAny: contexto mínimo, só o que a ferramenta usa
    const r = await f.executa(ctx as any, {
      imagens: [
        { url: 'https://www.museu.org/obra.png', titulo: 'A obra' },
        { url: 'https://museu.org/pagina' },
      ],
    })
    expect(r).toContain('1 image(s) in the answer')
    expect(r).toContain('did not show https://museu.org/pagina')
    expect(parts).toEqual([
      { tipo: 'delivery', entregaId: 'en1', titulo: 'A obra', formato: 'png', resumo: 'museu.org' },
    ])
    const { readdirSync } = await import('node:fs')
    const [file] = readdirSync(join(folder, 'imagens-da-web'))
    expect(file).toMatch(/^[0-9a-f]{12}\.png$/)
    expect(readFileSync(join(folder, 'imagens-da-web', file as string))).toEqual(Buffer.from(PNG))
  })
})
