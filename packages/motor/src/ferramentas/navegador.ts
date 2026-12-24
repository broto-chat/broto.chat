import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, extname } from 'node:path'
import { type DownloadedFileResponse, type DownloadedFilesResponse, fileSummary } from '@broto/tipos'
import {
  type Contexto,
  dentro,
  type Ferramenta,
  foto,
  maquinaLivre,
  obj,
  str,
  tamanhoLegivel,
  texto,
} from './comum'

const nomeDeArquivo = (n: string) =>
  n
    .replace(/[/\\\0]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 120) || 'file'

async function esperaTelaLivre(ctx: Contexto, ms = 15_000) {
  const m = ctx.maquina
  if (!m) return false
  const fim = Date.now() + ms
  while (Date.now() < fim) {
    if (!m.central.assumidaPor(m.id, ctx.agente.id)) return true
    await Bun.sleep(500)
  }
  return !m.central.assumidaPor(m.id, ctx.agente.id)
}

export const ORDEM = 12

export const ferramentas: Ferramenta[] = [
  {
    nome: 'navegador_reiniciar',
    grupo: 'computador',
    nivel: 'escrever',
    descricao:
      'Closes your browser when it hangs, stops responding or fills up with tabs, so you can open it again with navegador_abrir. Logins are kept: the profile is the same.',
    parametros: obj({}),
    risco: () => 'low',
    titulo: () => 'Restart the browser',
    async executa(ctx) {
      const m = await maquinaLivre(ctx)
      await m.central.pede(m.id, { tipo: 'navegador-fecha', agente: ctx.agente.id }, 20_000)
      return 'Browser closed. Open it again with navegador_abrir; the logins are still there.'
    },
  },
  {
    nome: 'navegador_baixados',
    grupo: 'computador',
    nivel: 'ler',
    descricao:
      'Lists what your browser downloaded (spreadsheets, PDFs, reports), newest first. After clicking download, wait a few seconds and check here.',
    parametros: obj({}),
    risco: () => 'low',
    deFora: () => 'browser downloads list',
    titulo: () => 'View downloads',
    async executa(ctx) {
      const m = ctx.maquina
      if (!m) throw new Error('you do not have a machine')
      const r = await m.central.pede<DownloadedFilesResponse>(
        m.id,
        { tipo: 'baixados', agente: ctx.agente.id },
        20_000,
      )
      if (!r.arquivos.length)
        return 'No finished download yet. If you just clicked download, wait a few seconds and look again.'
      const agora = Date.now()
      return r.arquivos
        .map(
          (a) =>
            `- ${a.nome} · ${tamanhoLegivel(a.tamanho)} · ${Math.max(0, Math.round((agora - a.em) / 60_000))} min ago`,
        )
        .join('\n')
    },
  },
  {
    nome: 'entregar_baixado',
    grupo: 'computador',
    nivel: 'ler',
    descricao:
      'Delivers in the conversation a file your browser downloaded (see the name in navegador_baixados). It becomes a card for the person to open and download, and it is also kept in your folder, in baixados/. Up to 10 MB.',
    parametros: obj(
      { nome: str('the file name, as shown in navegador_baixados'), titulo: str('short title') },
      ['nome'],
    ),
    risco: () => 'low',
    titulo: (a) => `Deliver ${texto(a.titulo, texto(a.nome))}`,
    async executa(ctx, a) {
      const m = ctx.maquina
      if (!m) throw new Error('you do not have a machine')
      const r = await m.central.pede<DownloadedFileResponse>(
        m.id,
        { tipo: 'baixado', agente: ctx.agente.id, nome: texto(a.nome) },
        60_000,
      )
      const caminho = `baixados/${nomeDeArquivo(r.nome)}`
      const alvo = dentro(ctx.pasta, caminho)
      await mkdir(dirname(alvo), { recursive: true })
      const bytes = Buffer.from(r.base64, 'base64')
      await writeFile(alvo, bytes)
      const formato = extname(caminho).slice(1).toLowerCase() || 'bin'
      const e = ctx.db.criaEntrega({
        workspaceId: ctx.agente.workspaceId,
        agenteId: ctx.agente.id,
        execucaoId: ctx.execucao.id,
        titulo: texto(a.titulo, r.nome),
        formato,
        caminho,
        tamanho: bytes.length,
      })
      ctx.partes.push({
        tipo: 'delivery',
        entregaId: e.id,
        titulo: e.titulo,
        formato,
        resumo: fileSummary(formato, bytes, bytes.length),
      })
      ctx.avisa({ tipo: 'entrega', entrega: e })
      return `Delivery created: ${e.titulo} (${tamanhoLegivel(bytes.length)}). The person can already open it in the conversation.`
    },
  },
  {
    nome: 'pedir_ajuda_na_tela',
    grupo: 'computador',
    nivel: 'ler',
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
    titulo: (a) => `I need you on the screen: ${texto(a.o_que).slice(0, 160)}`,
    async executa(ctx) {
      const ap = ctx.chamadaId ? ctx.db.aprovacaoDaChamada(ctx.execucao.id, ctx.chamadaId) : null
      const quem = ap?.decididaPor ? (ctx.db.pessoa(ap.decididaPor)?.nome ?? 'The person') : 'The person'
      const nota = ap?.resposta && ap.resposta !== 'feito' ? ` Note: ${ap.resposta}` : ''
      const base = `${quem} did what you asked on the screen and handed control back.${nota} Look again before carrying on: the page may have changed.`
      if (!(await esperaTelaLivre(ctx)))
        return `${base} The screen is still with ${quem}; wait or carry on with commands only.`
      try {
        return await foto(ctx, base)
      } catch {
        return base
      }
    },
  },
]
