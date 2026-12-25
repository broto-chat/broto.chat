import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, extname } from 'node:path'
import { type DownloadedFileResponse, type DownloadedFilesResponse, fileSummary } from '@broto/types'
import { type Context, freeMachine, inside, obj, photo, readableSize, str, type Tool, text } from './common'

const fileName = (n: string) =>
  n
    .replace(/[/\\\0]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 120) || 'file'

async function waitFreeScreen(ctx: Context, ms = 15_000) {
  const m = ctx.maquina
  if (!m) return false
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (!m.central.assumedBy(m.id, ctx.agente.id)) return true
    await Bun.sleep(500)
  }
  return !m.central.assumedBy(m.id, ctx.agente.id)
}

export const BROWSER_ORDER = 12

export const browserTools: Tool[] = [
  {
    nome: 'navegador_reiniciar',
    grupo: 'computador',
    nivel: 'write',
    actsOnScreen: true,
    descricao:
      'Closes your browser when it hangs, stops responding or fills up with tabs, so you can open it again with navegador_abrir. Logins are kept: the profile is the same.',
    parametros: obj({}),
    risco: () => 'low',
    titulo: (_, t) => t('titulo.navegador.reiniciar'),
    async executa(ctx) {
      const m = await freeMachine(ctx)
      await m.central.request(m.id, { tipo: 'navegador-fecha', agente: ctx.agente.id }, 20_000)
      return 'Browser closed. Open it again with navegador_abrir; the logins are still there.'
    },
  },
  {
    nome: 'navegador_baixados',
    grupo: 'computador',
    nivel: 'read',
    descricao:
      'Lists what your browser downloaded (spreadsheets, PDFs, reports), newest first. After clicking download, wait a few seconds and check here.',
    parametros: obj({}),
    risco: () => 'low',
    deFora: () => 'browser downloads list',
    titulo: (_, t) => t('titulo.navegador.baixados'),
    async executa(ctx) {
      const m = ctx.maquina
      if (!m) throw new Error('you do not have a machine')
      const r = await m.central.request<DownloadedFilesResponse>(
        m.id,
        { tipo: 'baixados', agente: ctx.agente.id },
        20_000,
      )
      if (!r.arquivos.length)
        return 'No finished download yet. If you just clicked download, wait a few seconds and look again.'
      const now = Date.now()
      return r.arquivos
        .map(
          (a) =>
            `- ${a.nome} · ${readableSize(a.tamanho)} · ${Math.max(0, Math.round((now - a.em) / 60_000))} min ago`,
        )
        .join('\n')
    },
  },
  {
    nome: 'entregar_baixado',
    grupo: 'computador',
    nivel: 'read',
    descricao:
      'Delivers in the conversation a file your browser downloaded (see the name in navegador_baixados). It becomes a card for the person to open and download, and it is also kept in your folder, in baixados/. Up to 10 MB.',
    parametros: obj(
      { nome: str('the file name, as shown in navegador_baixados'), titulo: str('short title') },
      ['nome'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.entregar', { nome: text(a.titulo, text(a.nome)) }),
    async executa(ctx, a) {
      const m = ctx.maquina
      if (!m) throw new Error('you do not have a machine')
      const r = await m.central.request<DownloadedFileResponse>(
        m.id,
        { tipo: 'baixado', agente: ctx.agente.id, nome: text(a.nome) },
        60_000,
      )
      const path = `baixados/${fileName(r.nome)}`
      const target = inside(ctx.pasta, path)
      await mkdir(dirname(target), { recursive: true })
      const bytes = Buffer.from(r.base64, 'base64')
      await writeFile(target, bytes)
      const format = extname(path).slice(1).toLowerCase() || 'bin'
      const e = ctx.db.createDelivery({
        workspaceId: ctx.agente.workspaceId,
        agenteId: ctx.agente.id,
        execucaoId: ctx.execucao.id,
        titulo: text(a.titulo, r.nome),
        formato: format,
        caminho: path,
        tamanho: bytes.length,
      })
      ctx.partes.push({
        tipo: 'delivery',
        entregaId: e.id,
        titulo: e.titulo,
        formato: format,
        resumo: fileSummary(format, bytes, bytes.length),
      })
      ctx.avisa({ tipo: 'entrega', entrega: e })
      return `Delivery created: ${e.titulo} (${readableSize(bytes.length)}). The person can already open it in the conversation.`
    },
  },
  {
    nome: 'pedir_ajuda_na_tela',
    grupo: 'computador',
    nivel: 'read',
    pedePessoa: true,
    categoria: 'agentes',
    descricao:
      'Asks a person to take over your screen and do something only they can: sign in to an account, a code that arrived on their phone, an "I am not a robot" check, accept a term, choose between accounts. ' +
      'They open your screen from the conversation, do it and hand it back; you wait and then carry on from where they left off. ' +
      'Leave the screen on the right page before asking and say exactly what you need. Never try to solve a robot check yourself.',
    parametros: obj(
      {
        o_que: str('what the person needs to do, in one sentence: "Sign in to the company Google account"'),
        detalhe: str('optional: where it is, what you already tried, what to do afterwards'),
      },
      ['o_que'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.navegador.tela', { oQue: text(a.o_que).slice(0, 160) }),
    async executa(ctx) {
      const app = ctx.chamadaId ? ctx.db.callApproval(ctx.execucao.id, ctx.chamadaId) : null
      const who = app?.decididaPor ? (ctx.db.person(app.decididaPor)?.nome ?? 'The person') : 'The person'
      const note = app?.resposta && app.resposta !== 'feito' ? ` Note: ${app.resposta}` : ''
      const base = `${who} did what you asked on the screen and handed control back.${note} Look again before carrying on: the page may have changed.`
      if (!(await waitFreeScreen(ctx)))
        return `${base} The screen is still with ${who}; wait or carry on with commands only.`
      try {
        return await photo(ctx, base)
      } catch {
        return base
      }
    },
  },
]
