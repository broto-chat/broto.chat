import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { baixaImagem, buscaNaWeb } from '../buscaWeb'
import { htmlParaTexto } from '../conteudoDeFora'
import { buscaSegura } from '../destinoSeguro'
import { type Ferramenta, LIMITE, obj, rede, str, texto } from './comum'

const mostradas = new Map<string, number>()

export function dicaDePaginaVazia(texto: string, temMaquina: boolean) {
  if (texto.replace(/\s+/g, ' ').trim().length >= 400) return ''
  return temMaquina
    ? '\n\n[This page builds its content in the browser and arrived almost empty. Open it with navegador_abrir and read it with navegador_ler.]'
    : '\n\n[This page builds its content in the browser and arrived almost empty. To really read it, you need a computer with a browser: tell the person that.]'
}

export const ORDEM = 4

export const ferramentas: Ferramenta[] = [
  {
    nome: 'abrir_pagina',
    grupo: 'web',
    nivel: 'ler',
    descricao: 'Opens a public page or API (GET) and returns the text.',
    parametros: obj({ url: str('https address') }, ['url']),
    risco: () => 'baixo',
    titulo: (a) =>
      `Open ${texto(a.url)
        .replace(/^https?:\/\//, '')
        .slice(0, 60)}`,
    deFora: (a) => `page ${texto(a.url).slice(0, 200)}`,
    async executa(ctx, a) {
      const url = texto(a.url)
      if (!/^https?:\/\//.test(url)) throw new Error('use an http or https address')
      const r = await buscaSegura(
        url,
        {
          signal: ctx.sinal
            ? AbortSignal.any([ctx.sinal, AbortSignal.timeout(20_000)])
            : AbortSignal.timeout(20_000),
          headers: { 'user-agent': 'broto.chat' },
        },
        rede(ctx),
      )
      const corpo = await r.text()
      const html = (r.headers.get('content-type') ?? '').includes('html')
      const limpo = html ? htmlParaTexto(corpo) : corpo
      return `HTTP ${r.status}\n${limpo.slice(0, LIMITE)}${html ? dicaDePaginaVazia(limpo, Boolean(ctx.maquina)) : ''}`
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
    risco: () => 'baixo',
    titulo: (a) => `Search “${texto(a.consulta).slice(0, 80)}”`,
    deFora: (a) => `search for ${texto(a.consulta).slice(0, 120)}`,
    async executa(ctx, a) {
      const consulta = texto(a.consulta).trim().slice(0, 300)
      if (!consulta) throw new Error('missing what to search for')
      const r = await buscaNaWeb(consulta, {
        braveKey: ctx.chave?.('BRAVE_API_KEY'),
        searxngUrl: ctx.chave?.('SEARXNG_URL'),
        rede: rede(ctx),
        sinal: ctx.sinal,
        limite: Number(a.quantos) || 8,
      })
      if (!r.achados.length) return `Nothing found for “${consulta}” (${r.motor}).`
      return [
        `Results for “${consulta}” (${r.motor}):`,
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
    risco: () => 'baixo',
    titulo: (a) => `Show ${Array.isArray(a.imagens) ? a.imagens.length : 0} image(s)`,
    async executa(ctx, a) {
      const pedidas = (Array.isArray(a.imagens) ? a.imagens : []).slice(0, 6) as {
        url?: unknown
        titulo?: unknown
      }[]
      if (!pedidas.length) throw new Error('send at least one image')
      const ja = mostradas.get(ctx.execucao.id) ?? 0
      if (ja >= 10) return 'You already showed 10 images in this task; pass the next ones as links.'
      const linhas: string[] = []
      let feitas = 0
      for (const p of pedidas.slice(0, 10 - ja)) {
        const url = texto(p.url).trim()
        try {
          const { dados, formato } = await baixaImagem(url, rede(ctx), ctx.sinal)
          const nome = new Bun.CryptoHasher('sha256').update(dados).digest('hex').slice(0, 12)
          const caminho = `imagens-da-web/${nome}.${formato}`
          await mkdir(join(ctx.pasta, 'imagens-da-web'), { recursive: true })
          await writeFile(join(ctx.pasta, caminho), dados)
          const site = new URL(url).hostname.replace(/^www\./, '')
          const e = ctx.db.criaEntrega({
            workspaceId: ctx.agente.workspaceId,
            agenteId: ctx.agente.id,
            execucaoId: ctx.execucao.id,
            titulo: texto(p.titulo).trim().slice(0, 120) || `Image from ${site}`,
            formato,
            caminho,
            tamanho: dados.length,
          })
          ctx.partes.push({ tipo: 'entrega', entregaId: e.id, titulo: e.titulo, formato, resumo: site })
          ctx.avisa({ tipo: 'entrega', entrega: e })
          feitas++
          linhas.push(`ok: ${url}`)
        } catch (x) {
          linhas.push(`did not show ${url}: ${(x as Error).message} (pass it as a link)`)
        }
      }
      mostradas.set(ctx.execucao.id, ja + feitas)
      if (mostradas.size > 2000) mostradas.delete(mostradas.keys().next().value as string)
      return `${feitas} image(s) in the answer.\n${linhas.join('\n')}`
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
    risco: () => 'medio',
    titulo: (a) =>
      `${texto(a.metodo, 'POST').toUpperCase()} ${texto(a.url)
        .replace(/^https?:\/\//, '')
        .slice(0, 60)}`,
    deFora: (a) => `API ${texto(a.url).slice(0, 200)}`,
    async executa(ctx, a) {
      const metodo = texto(a.metodo, 'POST').toUpperCase()
      if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(metodo)) throw new Error('invalid method')
      const r = await buscaSegura(
        texto(a.url),
        {
          method: metodo,
          headers: { 'content-type': 'application/json' },
          ...(a.corpo ? { body: texto(a.corpo) } : {}),
          signal: ctx.sinal
            ? AbortSignal.any([ctx.sinal, AbortSignal.timeout(20_000)])
            : AbortSignal.timeout(20_000),
        },
        rede(ctx),
      )
      return `HTTP ${r.status}\n${(await r.text()).slice(0, 4000)}`
    },
  },
]
