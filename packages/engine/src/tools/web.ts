import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { API_CAP, CUT_NOTICE, PAGE_CAP, readBoundedBody } from '../boundedBody'
import { htmlForText } from '../outsideContent'
import { safeSearch } from '../safeDestination'
import { downloadImage, webSearch } from '../webSearch'
import { LIMIT, network, obj, str, type Tool, text } from './common'

const shown = new Map<string, number>()

export function emptyPageHint(text: string, hasMachine: boolean) {
  if (text.replace(/\s+/g, ' ').trim().length >= 400) return ''
  return hasMachine
    ? '\n\n[This page builds its content in the browser and arrived almost empty. Open it with navegador_abrir and read it with navegador_ler.]'
    : '\n\n[This page builds its content in the browser and arrived almost empty. To really read it, you need a computer with a browser: tell the person that.]'
}

export const WEB_ORDER = 4

export const webTools: Tool[] = [
  {
    nome: 'abrir_pagina',
    grupo: 'web',
    nivel: 'ler',
    descricao: 'Opens a public page or API (GET) and returns the text.',
    parametros: obj({ url: str('https address') }, ['url']),
    risco: () => 'low',
    titulo: (a, t) =>
      t('titulo.web.abrir', {
        url: text(a.url)
          .replace(/^https?:\/\//, '')
          .slice(0, 60),
      }),
    deFora: (a) => `page ${text(a.url).slice(0, 200)}`,
    async executa(ctx, a) {
      const url = text(a.url)
      if (!/^https?:\/\//.test(url)) throw new Error('use an http or https address')
      const r = await safeSearch(
        url,
        {
          signal: ctx.sinal
            ? AbortSignal.any([ctx.sinal, AbortSignal.timeout(20_000)])
            : AbortSignal.timeout(20_000),
          headers: { 'user-agent': 'broto.chat' },
        },
        network(ctx),
      )
      const read = await readBoundedBody(r, PAGE_CAP)
      const body = read.text
      const html = (r.headers.get('content-type') ?? '').includes('html')
      const clean = html ? htmlForText(body) : body
      return `HTTP ${r.status}\n${clean.slice(0, LIMIT)}${read.cut ? CUT_NOTICE : ''}${html ? emptyPageHint(clean, Boolean(ctx.maquina)) : ''}`
    },
  },
  {
    nome: 'buscar_na_web',
    grupo: 'web',
    nivel: 'ler',
    descricao:
      'Searches the web and returns the results (title, address and snippet). Use it for current facts, news, prices, ' +
      'documentation and anything that may have changed; then open the pages that matter with abrir_pagina ' +
      'and cite the sources with the links.',
    parametros: obj(
      {
        consulta: str('what to search for, in a few words'),
        quantos: { type: 'number', description: 'from 1 to 10; default 8' },
      },
      ['consulta'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.web.buscar', { consulta: text(a.consulta).slice(0, 80) }),
    deFora: (a) => `search for ${text(a.consulta).slice(0, 120)}`,
    async executa(ctx, a) {
      const query = text(a.consulta).trim().slice(0, 300)
      if (!query) throw new Error('missing what to search for')
      const r = await webSearch(query, {
        braveKey: ctx.chave?.('BRAVE_API_KEY'),
        searxngUrl: ctx.chave?.('SEARXNG_URL'),
        rede: network(ctx),
        sinal: ctx.sinal,
        limite: Number(a.quantos) || 8,
      })
      if (!r.achados.length) return `Nothing found for “${query}” (${r.motor}).`
      return [
        `Results for “${query}” (${r.motor}):`,
        ...r.achados.map((x, i) => `${i + 1}. ${x.titulo}\n   ${x.url}${x.trecho ? `\n   ${x.trecho}` : ''}`),
      ].join('\n')
    },
  },
  {
    nome: 'mostrar_imagens',
    grupo: 'web',
    nivel: 'ler',
    descricao:
      'Shows in the conversation web images you are talking about (a product, a place, a chart), by the ' +
      'https address of each image, up to 6 at a time. They are copied to your folder and appear in the answer; ' +
      'a Markdown image (![](…)) does not appear. Cite the site it came from.',
    parametros: obj(
      {
        imagens: {
          type: 'array',
          description: 'up to 6',
          items: {
            type: 'object',
            properties: { url: { type: 'string' }, titulo: { type: 'string' } },
            required: ['url'],
          },
        },
      },
      ['imagens'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.web.imagens', { n: Array.isArray(a.imagens) ? a.imagens.length : 0 }),
    async executa(ctx, a) {
      const requested = (Array.isArray(a.imagens) ? a.imagens : []).slice(0, 6) as {
        url?: unknown
        titulo?: unknown
      }[]
      if (!requested.length) throw new Error('send at least one image')
      const already = shown.get(ctx.execucao.id) ?? 0
      if (already >= 10) return 'You already showed 10 images in this task; pass the next ones as links.'
      const lines: string[] = []
      let done = 0
      for (const p of requested.slice(0, 10 - already)) {
        const url = text(p.url).trim()
        try {
          const { dados, formato } = await downloadImage(url, network(ctx), ctx.sinal)
          const name = new Bun.CryptoHasher('sha256').update(dados).digest('hex').slice(0, 12)
          const path = `imagens-da-web/${name}.${formato}`
          await mkdir(join(ctx.pasta, 'imagens-da-web'), { recursive: true })
          await writeFile(join(ctx.pasta, path), dados)
          const site = new URL(url).hostname.replace(/^www\./, '')
          const e = ctx.db.createDelivery({
            workspaceId: ctx.agente.workspaceId,
            agenteId: ctx.agente.id,
            execucaoId: ctx.execucao.id,
            titulo: text(p.titulo).trim().slice(0, 120) || `Image from ${site}`,
            formato,
            caminho: path,
            tamanho: dados.length,
          })
          ctx.partes.push({ tipo: 'delivery', entregaId: e.id, titulo: e.titulo, formato, resumo: site })
          ctx.avisa({ tipo: 'entrega', entrega: e })
          done++
          lines.push(`ok: ${url}`)
        } catch (x) {
          lines.push(`did not show ${url}: ${(x as Error).message} (pass it as a link)`)
        }
      }
      shown.set(ctx.execucao.id, already + done)
      if (shown.size > 2000) shown.delete(shown.keys().next().value as string)
      return `${done} image(s) in the answer.\n${lines.join('\n')}`
    },
  },
  {
    nome: 'chamar_api',
    grupo: 'web',
    nivel: 'escrever',
    descricao: 'Sends data to an API (POST, PUT, PATCH or DELETE).',
    parametros: obj(
      {
        url: str('https address'),
        metodo: str('POST, PUT, PATCH or DELETE'),
        corpo: str('JSON body, optional'),
      },
      ['url', 'metodo'],
    ),
    risco: () => 'medium',
    titulo: (a) =>
      `${text(a.metodo, 'POST').toUpperCase()} ${text(a.url)
        .replace(/^https?:\/\//, '')
        .slice(0, 60)}`,
    deFora: (a) => `API ${text(a.url).slice(0, 200)}`,
    async executa(ctx, a) {
      const method = text(a.metodo, 'POST').toUpperCase()
      if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) throw new Error('invalid method')
      const r = await safeSearch(
        text(a.url),
        {
          method: method,
          headers: { 'content-type': 'application/json' },
          ...(a.corpo ? { body: text(a.corpo) } : {}),
          signal: ctx.sinal
            ? AbortSignal.any([ctx.sinal, AbortSignal.timeout(20_000)])
            : AbortSignal.timeout(20_000),
        },
        network(ctx),
      )
      const read = await readBoundedBody(r, API_CAP)
      return `HTTP ${r.status}\n${read.text.slice(0, 4000)}${read.cut ? CUT_NOTICE : ''}`
    },
  },
]
