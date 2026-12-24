/** ADR 0063: prévia de link nas mensagens. Sem rede: o fetch e o resolvedor são trocados. */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { extractPreview, LinkPreviews } from './linkPreview'

setDefaultTimeout(30_000)

const PAGE = `<!doctype html><html><head>
<title>Título da aba</title>
<meta property="og:title" content="MASP &amp; tickets: o painel">
<meta name="description" content='Descrição   com
quebra'>
<meta property="og:site_name" content="MASP">
<meta property="og:image" content="https://cdn.exemplo/x.png">
</head><body>${'x'.repeat(1000)}</body></html>`

describe('extractPreview', () => {
  test('Open Graph first, entities decoded, no image', () => {
    expect(extractPreview(PAGE, 'https://www.masp.org/a')).toEqual({
      url: 'https://www.masp.org/a',
      site: 'MASP',
      titulo: 'MASP & tickets: o painel',
      descricao: 'Descrição com quebra',
    })
  })
  test('without Open Graph it uses <title> and the host name', () => {
    expect(extractPreview('<head><title>Olá &#233;</title></head>', 'https://www.ex.com/')).toEqual({
      url: 'https://www.ex.com/',
      site: 'ex.com',
      titulo: 'Olá é',
    })
  })
  test('without a title there is no preview', () => {
    expect(extractPreview('<head></head><body><h1>x</h1></body>', 'https://ex.com')).toBeNull()
  })
  test('ignores meta in the body and cuts long text', () => {
    const p = extractPreview(
      `<head><title>${'a'.repeat(300)}</title></head><meta property="og:title" content="corpo">`,
      'https://e.x',
    )
    expect(p?.titulo.length).toBe(140)
    expect(p?.titulo.endsWith('…')).toBe(true)
  })
})

const resolve = async (h: string) => (h === 'interno.test' ? ['10.0.0.5'] : ['93.184.216.34'])

describe('LinkPreviews', () => {
  test('fetches once, stores, and refuses scheme, credential and internal network', async () => {
    let calls = 0
    const p = new LinkPreviews({
      resolver: resolve,
      fetch: async () => {
        calls++
        return new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8' } })
      },
    })
    const [a, b] = await Promise.all([p.preview('https://masp.org/a#x'), p.preview('https://masp.org/a')])
    expect(a?.titulo).toBe('MASP & tickets: o painel')
    expect(b).toEqual(a)
    await p.preview('https://masp.org/a')
    expect(calls).toBe(1)
    expect(await p.preview('javascript:alert(1)')).toBeNull()
    expect(await p.preview('https://u:s@masp.org/')).toBeNull()
    expect(await p.preview('não é url')).toBeNull()
    expect(await p.preview('https://interno.test/')).toBeNull()
    expect(calls).toBe(1)
  })
  test('what is not HTML does not become a preview, and the failure is also stored for a while', async () => {
    let now = 0
    let calls = 0
    const p = new LinkPreviews(
      {
        resolver: resolve,
        fetch: async () => {
          calls++
          return new Response('%PDF', { headers: { 'content-type': 'application/pdf' } })
        },
      },
      () => now,
    )
    expect(await p.preview('https://ex.com/a.pdf')).toBeNull()
    expect(await p.preview('https://ex.com/a.pdf')).toBeNull()
    expect(calls).toBe(1)
    now += 16 * 60_000
    await p.preview('https://ex.com/a.pdf')
    expect(calls).toBe(2)
  })
})

describe('page body', () => {
  const bodyWithoutEnd = (start: string, read: { bytes: number }) => {
    const piece = new TextEncoder().encode('x'.repeat(64 * 1024))
    let first = true
    return new ReadableStream<Uint8Array>({
      pull(c) {
        const v = first ? new TextEncoder().encode(start) : piece
        first = false
        read.bytes += v.length
        c.enqueue(v)
      },
    })
  }
  const previews = (body: ReadableStream<Uint8Array>) =>
    new LinkPreviews({
      resolver: resolve,
      fetch: async () => new Response(body, { headers: { 'content-type': 'text/html' } }),
    })

  test('stops at the end of <head>, even if the page does not end', async () => {
    const read = { bytes: 0 }
    const p = previews(bodyWithoutEnd('<html><head><title>Curta</title></head><body>', read))
    expect((await p.preview('https://ex.com/sem-fim'))?.titulo).toBe('Curta')
    expect(read.bytes).toBeLessThan(70 * 1024)
  })

  test('without </head>, reads at most 512 KB and does not store the whole page', async () => {
    const read = { bytes: 0 }
    const p = previews(bodyWithoutEnd('<html><head><title>Enorme</title>', read))
    expect((await p.preview('https://ex.com/enorme'))?.titulo).toBe('Enorme')
    expect(read.bytes).toBeLessThan(700 * 1024)
  })
})

describe('rota /previa', () => {
  const dir = temporaryFolder('broto-previa-')
  let app: ReturnType<typeof createApp>
  let cookie = ''
  let ws = ''
  beforeAll(async () => {
    const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
    const previews = new LinkPreviews({
      resolver: resolve,
      fetch: async () => new Response(PAGE, { headers: { 'content-type': 'text/html' } }),
    })
    app = createApp({
      config: cfg,
      db: new Db(),
      cifra: await createCipher('s'.repeat(32)),
      previas: previews,
    })
    const r = await app.app.request('http://localhost/api/account/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'Ana', email: 'ana@previa.test', senha: 'senha-bem-longa-1' }),
    })
    cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
  })
  afterAll(() => {
    app.encerra()
    rmSync(dir, { recursive: true, force: true })
  })

  test('workspace members get the preview; whoever did not join does not', async () => {
    const url = encodeURIComponent('https://masp.org/a')
    const r = await app.app.request(`http://localhost/api/w/${ws}/preview?url=${url}`, {
      headers: { cookie },
    })
    expect(r.status).toBe(200)
    expect(((await r.json()) as { previa: { titulo: string } }).previa.titulo).toBe(
      'MASP & tickets: o painel',
    )
    const outside = await app.app.request(`http://localhost/api/w/${ws}/preview?url=${url}`)
    expect(outside.status).toBe(401)
  })
})
