import type { Config } from '@broto/config'
import type { Banco } from '@broto/db'
import {
  type Aviso,
  descreveErro,
  destinoDoPedido,
  horaNoFuso,
  IDIOMA_PADRAO,
  type Id,
  type Idioma,
  type Preferencias,
  permissoesDe,
  type Workspace,
} from '@broto/tipos'
import { entregaVisivel } from '../avisoVisivel'
import type { Cifra } from '../cifra'
import type { Enviador } from '../email'
import type { Campos } from '../falha'
import type { Permissoes } from '../http/contexto'
import { idiomaDaPessoa, traduzNoIdioma } from '../http/idioma'
import type { Log } from '../observabilidade'
import { ehDoApp, enviaPushApp } from '../pushApp'
import { type AvisoPush, chavesVapid, enviaPush, type Inscricao } from '../webpush'

type Traduz = (texto: string, campos?: Campos) => string

export interface DepsAvisos {
  db: Banco
  cfg: Config
  cifra: Cifra
  enviador: Enviador | null
  log: Log
  permissoes: Permissoes
  buscaPush?: (url: string, init: RequestInit) => Promise<Response>
}

const emSilencio = (p: Preferencias, fuso: string) => {
  const sil = p.notificacoes.silencio
  if (!sil) return false
  const agora = horaNoFuso(Date.now(), fuso)
  return sil.de <= sil.ate ? agora >= sil.de && agora < sil.ate : agora >= sil.de || agora < sil.ate
}

export function criaAvisosForaDoApp({ db, cfg, cifra, enviador, log, permissoes, buscaPush }: DepsAvisos) {
  const { contextoDe, leitorDe, conversaDaExecucao, visaoDe } = permissoes
  const porEmail = (wsId: Id, a: Aviso) => {
    const ws = db.workspace(wsId)
    if (!ws) return
    let tipo: keyof Preferencias['notificacoes']['tipos'] | null = null
    let assunto: (t: Traduz) => string = () => ''
    let texto: (t: Traduz) => string = () => ''
    let so: Id | null = null
    let para: Id[] | null = null
    let caminho = `/w/${wsId}`
    if (a.tipo === 'aprovacao' && a.aprovacao.estado === 'pendente') {
      const ag = db.agente(a.aprovacao.agenteId)
      if (ag) para = destinoDoPedido(ag, db.setores(wsId))
      tipo = 'aprovacoes'
      caminho = `/w/${wsId}/caixa`
      assunto = (t) => t('{agent} is asking for your ok', { agent: ag?.nome ?? t('An agent') })
      texto = (t) =>
        `${a.aprovacao.titulo}\n\n${t('Open broto.chat to approve or decline:')}\n${cfg.PUBLIC_URL}/w/${wsId}`
    } else if (a.tipo === 'execucao' && a.execucao.estado === 'falhou') {
      const ag = db.agente(a.execucao.agenteId)
      tipo = 'falhas'
      if (a.execucao.conversaId) caminho = `/w/${wsId}/c/${a.execucao.conversaId}`
      assunto = (t) =>
        t('{agent} could not finish: {title}', { agent: ag?.nome ?? t('An agent'), title: a.execucao.titulo })
      texto = (t) => `${a.execucao.erro ?? t('Something went wrong.')}\n\n${cfg.PUBLIC_URL}/w/${wsId}`
    } else if (a.tipo === 'entrega') {
      const conversaId = a.entrega.execucaoId ? (db.execucao(a.entrega.execucaoId)?.conversaId ?? null) : null
      if (conversaId)
        para = db
          .participantes(conversaId)
          .filter((x) => x.tipo === 'pessoa')
          .map((x) => x.id)
      tipo = 'entregas'
      assunto = (t) => t('Ready: {title}', { title: a.entrega.titulo })
      caminho = `/w/${wsId}/biblioteca`
      texto = (t) =>
        `${t('{format} ready in the Library:', { format: a.entrega.formato.toUpperCase() })}\n${cfg.PUBLIC_URL}/w/${wsId}/biblioteca`
    } else if (a.tipo === 'mensagem' && a.mensagem.autorTipo === 'agente') {
      const ag = db.agente(a.mensagem.autorId ?? '')
      const citado = db
        .membros(wsId)
        .find((m) => new RegExp(`@${m.nome.split(' ')[0]}\\b`, 'iu').test(a.mensagem.texto))
      if (citado) {
        tipo = 'mencoes'
        so = citado.id
        caminho = `/w/${wsId}/c/${a.conversaId}`
        assunto = (t) => t('{agent} mentioned you', { agent: ag?.nome ?? t('An agent') })
        texto = () => `${a.mensagem.texto.slice(0, 2000)}\n\n${cfg.PUBLIC_URL}/w/${wsId}/c/${a.conversaId}`
      }
    }
    if (!tipo) return
    for (const m of db.membros(wsId)) {
      const pref = db.preferencias(wsId, m.id)
      if (!pref.notificacoes.tipos[tipo]) continue
      const porMail = !!enviador && pref.notificacoes.email
      const aparelhos = db.pushDe(m.id)
      if (!porMail && aparelhos.length === 0) continue
      if (so && m.id !== so) continue
      if (para && !para.includes(m.id)) continue
      let pode = false
      try {
        pode = emailVisivel(ws, m.id, a)
      } catch {}
      if (!pode) continue
      if (emSilencio(pref, ws.ajustes.fuso)) continue
      const idioma = idiomaDaPessoa(db.pessoa(m.id))
      const t: Traduz = (chave, campos) => traduzNoIdioma(idioma, chave, campos)
      const assuntoDe = assunto(t)
      const textoDe = texto(t)
      if (porMail && enviador)
        enviador({ para: m.email, assunto: assuntoDe, texto: textoDe }).catch((e) =>
          log.error('e-mail', { erro: descreveErro(e) }),
        )
      if (aparelhos.length > 0)
        void empurra(
          aparelhos,
          { titulo: assuntoDe, texto: textoDe.split('\n')[0] ?? '', url: caminho, etiqueta: tipo },
          idioma,
        ).catch((e) => log.error('push', { erro: descreveErro(e) }))
    }
  }
  const empurra = async (aparelhos: Inscricao[], aviso: AvisoPush, idioma: Idioma = IDIOMA_PADRAO) => {
    const doApp = aparelhos.filter((i) => ehDoApp(i.endpoint)).map((i) => i.endpoint)
    let enviados = 0
    if (doApp.length) {
      const mortos = await enviaPushApp(doApp, aviso, buscaPush, idioma)
      for (const morto of mortos) db.apagaPush(morto)
      enviados += doApp.length - mortos.length
    }
    const navegadores = aparelhos.filter((i) => !ehDoApp(i.endpoint))
    if (!navegadores.length) return enviados
    const k = await chavesVapid(db, cifra)
    const contato = cfg.PUBLIC_URL.startsWith('https://') ? cfg.PUBLIC_URL : 'https://broto.chat'
    for (const i of navegadores) {
      const r = await enviaPush(i, aviso, k, contato, buscaPush)
      if (r === 'expirada') db.apagaPush(i.endpoint)
      if (r === 'enviado') enviados++
    }
    return enviados
  }
  const emailVisivel = (ws: Workspace, pessoaId: Id, a: Aviso) => {
    if (a.tipo === 'execucao') {
      if (!visaoDe(ws, pessoaId).ve(a.execucao.agenteId)) return false
      return leitorDe(ws, pessoaId, permissoesDe(contextoDe(ws, pessoaId))).trabalho(a.execucao)
    }
    if (a.tipo === 'entrega') {
      const l = leitorDe(ws, pessoaId, permissoesDe(contextoDe(ws, pessoaId)))
      return entregaVisivel(
        a.entrega,
        { ve: visaoDe(ws, pessoaId).ve, decide: l.decide },
        l.participa,
        conversaDaExecucao,
      )
    }
    return true
  }
  return { porEmail, empurra }
}
