import type { Config } from '@broto/config'
import type { Db } from '@broto/db'
import {
  describeError,
  type Id,
  type Notice,
  noticeKey,
  type Preferences,
  permissionsOf,
  requestDestination,
  timezoneHour,
  type Workspace,
  type WorkspaceLanguage,
} from '@broto/types'
import type { Cipher } from '../cipher'
import type { Sender } from '../email'
import type { Fields } from '../failure'
import type { Permissions } from '../http/context'
import { personLanguage, translateInLanguage } from '../http/language'
import type { Log } from '../observability'
import { isFromApp, sendPushApp } from '../pushApp'
import { visibleDelivery } from '../visibleNotice'
import { type PushNotice, type Subscription, sendPush, vapidKeys } from '../webpush'

type Translate = (text: string, fields?: Fields) => string

export interface DepsNotices {
  db: Db
  cfg: Config
  cifra: Cipher
  enviador: Sender | null
  log: Log
  permissoes: Permissions
  buscaPush?: (url: string, init: RequestInit) => Promise<Response>
}

const inSilence = (p: Preferences, timezone: string) => {
  const sil = p.notificacoes.silencio
  if (!sil) return false
  const now = timezoneHour(Date.now(), timezone)
  return sil.de <= sil.ate ? now >= sil.de && now < sil.ate : now >= sil.de || now < sil.ate
}

export function createNoticesOutsideApp({
  db,
  cfg,
  cifra,
  enviador,
  log,
  permissoes,
  buscaPush,
}: DepsNotices) {
  const { contextoDe, leitorDe, conversaDaExecucao, visaoDe } = permissoes
  const byEmail = (wsId: Id, a: Notice) => {
    const ws = db.workspace(wsId)
    if (!ws) return
    let type: keyof Preferences['notificacoes']['tipos'] | null = null
    let subject: (t: Translate) => string = () => ''
    let text: (t: Translate) => string = () => ''
    let only: Id | null = null
    let target: Id[] | null = null
    let path = `/w/${wsId}`
    let browserUrl: string | undefined
    if (a.tipo === 'aprovacao' && a.aprovacao.estado === 'pending') {
      const agentEntry = db.agent(a.aprovacao.agenteId)
      if (agentEntry) target = requestDestination(agentEntry, db.departments(wsId))
      type = 'aprovacoes'
      path = `/w/${wsId}/caixa`
      browserUrl = `${path}?request=${a.aprovacao.id}`
      subject = (t) => t('{agent} is asking for your ok', { agent: agentEntry?.nome ?? t('An agent') })
      text = (t) =>
        `${a.aprovacao.titulo}\n\n${t('Open broto.chat to approve or decline:')}\n${cfg.PUBLIC_URL}/w/${wsId}`
    } else if (a.tipo === 'execucao' && a.execucao.estado === 'failed') {
      const agentEntry = db.agent(a.execucao.agenteId)
      type = 'falhas'
      subject = (t) =>
        t('{agent} could not finish: {title}', {
          agent: agentEntry?.nome ?? t('An agent'),
          title: a.execucao.titulo,
        })
      text = (t) => `${a.execucao.erro ?? t('Something went wrong.')}\n\n${cfg.PUBLIC_URL}/w/${wsId}`
    } else if (a.tipo === 'entrega') {
      const conversationId = a.entrega.execucaoId
        ? (db.getRun(a.entrega.execucaoId)?.conversaId ?? null)
        : null
      if (conversationId)
        target = db
          .participants(conversationId)
          .filter((x) => x.tipo === 'person')
          .map((x) => x.id)
      type = 'entregas'
      subject = (t) => t('Ready: {title}', { title: a.entrega.titulo })
      path = `/w/${wsId}/biblioteca`
      text = (t) =>
        `${t('{format} ready in the Library:', { format: a.entrega.formato.toUpperCase() })}\n${cfg.PUBLIC_URL}/w/${wsId}/biblioteca`
    } else if (a.tipo === 'mensagem' && a.mensagem.autorTipo === 'agent') {
      const agentEntry = db.agent(a.mensagem.autorId ?? '')
      const cited = db
        .members(wsId)
        .find((m) => new RegExp(`@${m.nome.split(' ')[0]}\\b`, 'iu').test(a.mensagem.texto))
      if (cited) {
        type = 'mencoes'
        only = cited.id
        path = `/w/${wsId}/c/${a.conversaId}`
        subject = (t) => t('{agent} mentioned you', { agent: agentEntry?.nome ?? t('An agent') })
        text = () => `${a.mensagem.texto.slice(0, 2000)}\n\n${cfg.PUBLIC_URL}/w/${wsId}/c/${a.conversaId}`
      }
    }
    if (!type) return
    for (const m of db.members(wsId)) {
      const pref = db.preferences(wsId, m.id)
      if (!pref.notificacoes.tipos[type]) continue
      const byMail = !!enviador && pref.notificacoes.email
      const devices = db.pushOf(m.id)
      if (!byMail && devices.length === 0) continue
      if (only && m.id !== only) continue
      if (target && !target.includes(m.id)) continue
      let can = false
      try {
        can = visibleEmail(ws, m.id, a)
      } catch {}
      if (!can) continue
      if (inSilence(pref, ws.ajustes.fuso)) continue
      const language = personLanguage(db.person(m.id))
      const t: Translate = (key, fields) => translateInLanguage(language, key, fields)
      const subjectOf = subject(t)
      const textOf = text(t)
      if (byMail && enviador)
        enviador({ para: m.email, assunto: subjectOf, texto: textOf }).catch((e) =>
          log.error('e-mail', { erro: describeError(e) }),
        )
      if (devices.length > 0)
        void push(
          devices,
          {
            titulo: subjectOf,
            texto: textOf.split('\n')[0] ?? '',
            url: path,
            etiqueta: type,
            key: noticeKey(a),
            browserUrl,
          },
          language,
        ).catch((e) => log.error('push', { erro: describeError(e) }))
    }
  }
  const push = async (devices: Subscription[], notice: PushNotice, language: WorkspaceLanguage) => {
    const fromApp = devices.filter((i) => isFromApp(i.endpoint)).map((i) => i.endpoint)
    let sent = 0
    if (fromApp.length) {
      const deadSubscriptions = await sendPushApp(fromApp, notice, language, buscaPush)
      for (const dead of deadSubscriptions) db.deletePush(dead)
      sent += fromApp.length - deadSubscriptions.length
    }
    const browsers = devices.filter((i) => !isFromApp(i.endpoint))
    if (!browsers.length) return sent
    const { browserUrl, ...rest } = notice
    const forBrowser = { ...rest, url: browserUrl ?? notice.url }
    const k = await vapidKeys(db, cifra)
    const contact = cfg.PUBLIC_URL.startsWith('https://') ? cfg.PUBLIC_URL : 'https://broto.chat'
    for (const i of browsers) {
      const r = await sendPush(i, forBrowser, k, contact, buscaPush)
      if (r === 'expirada') db.deletePush(i.endpoint)
      if (r === 'enviado') sent++
    }
    return sent
  }
  const visibleEmail = (ws: Workspace, personId: Id, a: Notice) => {
    if (a.tipo === 'execucao') {
      if (!visaoDe(ws, personId).ve(a.execucao.agenteId)) return false
      return leitorDe(ws, personId, permissionsOf(contextoDe(ws, personId))).trabalho(a.execucao)
    }
    if (a.tipo === 'entrega') {
      const l = leitorDe(ws, personId, permissionsOf(contextoDe(ws, personId)))
      return visibleDelivery(
        a.entrega,
        { ve: visaoDe(ws, personId).ve, decide: l.decide },
        l.participa,
        conversaDaExecucao,
      )
    }
    return true
  }
  return { porEmail: byEmail, empurra: push }
}
