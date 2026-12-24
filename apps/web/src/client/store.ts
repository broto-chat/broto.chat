import type { Approval, Notice, Permission, Preferences, Run, ScreenState } from '@broto/types'
import { translate } from '@broto/types'
import { useSyncExternalStore } from 'react'
import { type Account, api, type Inbox, type Panel } from './api'
import { drafts } from './deviceDraft'

export interface State {
  conta: Account | null
  ws: string | null
  painel: Panel | null
  execucoes: Record<string, Run>
  aberta: string | null
  conexao: 'ligada' | 'caiu' | 'nenhuma'
  caixa: Inbox | null
  telas: Record<string, ScreenState>
  prefs: Preferences | null
}

let state: State = {
  conta: null,
  ws: null,
  painel: null,
  execucoes: {},
  aberta: null,
  conexao: 'nenhuma',
  caixa: null,
  telas: {},
  prefs: null,
}
const listeners = new Set<() => void>()
const noticeListeners = new Set<(a: Notice) => void>()

export const current = () => state
export function change(f: (e: State) => Partial<State>) {
  state = { ...state, ...f(state) }
  for (const o of listeners) o()
}

export function useEstado<T>(sel: (e: State) => T): T {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => sel(state),
    () => sel(state),
  )
}

export function listenState(f: () => void) {
  listeners.add(f)
  return () => {
    listeners.delete(f)
  }
}

export function listenNotices(f: (a: Notice) => void) {
  noticeListeners.add(f)
  return () => {
    noticeListeners.delete(f)
  }
}

const changePanel = (f: (p: Panel) => Partial<Panel>) =>
  change((e) => (e.painel ? { painel: { ...e.painel, ...f(e.painel) } } : {}))

let reactions: (a: Notice) => void = () => {}
export function enableReactions(f: (a: Notice) => void) {
  reactions = f
}

let inboxClock: ReturnType<typeof setTimeout> | undefined
export function reloadInbox(already = false) {
  clearTimeout(inboxClock)
  inboxClock = setTimeout(
    () => {
      const ws = state.ws
      if (!ws) return
      api
        .caixa(ws)
        .then((inbox) => state.ws === ws && change(() => ({ caixa: inbox })))
        .catch(() => {})
    },
    already ? 0 : 700,
  )
}
const TOUCHES_INBOX = new Set(['aprovacao', 'mensagem', 'execucao', 'entrega', 'tarefa', 'pagina'])

export async function changePreferences(f: (p: Preferences) => Preferences) {
  const ws = state.ws
  const before = state.prefs
  if (!ws || !before) return
  const fresh = f(before)
  change(() => ({ prefs: fresh }))
  await api.salvaPreferencias(ws, fresh).catch(() => change(() => ({ prefs: before })))
}

export const toggleConversation = (list: keyof Preferences['conversas'], id: string) =>
  changePreferences((p) => {
    const atual = p.conversas[list]
    return {
      ...p,
      conversas: {
        ...p.conversas,
        [list]: atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id],
      },
    }
  })

function inSilence(p: Preferences) {
  const s = p.notificacoes.silencio
  if (!s) return false
  const timezone = state.painel?.workspace.ajustes.fuso
  const now = new Date().toLocaleTimeString('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
  })
  return s.de <= s.ate ? now >= s.de && now < s.ate : now >= s.de || now < s.ate
}

function browserNotice(a: Notice) {
  const p = state.prefs
  if (!p?.notificacoes.navegador || typeof Notification === 'undefined') return
  const away = document.hidden || (a.tipo === 'reuniao-comecando' && !document.hasFocus())
  if (Notification.permission !== 'granted' || !away || inSilence(p)) return
  const nome = (id: string | null | undefined) =>
    state.painel?.agentes.find((x) => x.id === id)?.nome ?? translate('client.notify.anAgent')
  const t = p.notificacoes.tipos
  let title = ''
  let body = ''
  if (a.tipo === 'aprovacao' && a.aprovacao.estado === 'pending' && t.aprovacoes) {
    title = translate('client.notify.asksOk', { name: nome(a.aprovacao.agenteId) })
    body = a.aprovacao.titulo
  } else if (a.tipo === 'execucao' && a.execucao.estado === 'failed' && t.falhas) {
    title = translate('client.notify.failed', { name: nome(a.execucao.agenteId) })
    body = a.execucao.titulo
  } else if (a.tipo === 'reuniao-comecando') {
    title = translate('client.notify.meetingStarts', { title: a.evento.titulo })
    body = translate('client.notify.meetingBody')
  } else if (a.tipo === 'entrega' && t.entregas) {
    title = translate('client.notify.delivered', { name: nome(a.entrega.agenteId) })
    body = a.entrega.titulo
  } else if (a.tipo === 'mensagem' && a.mensagem.autorTipo === 'agent' && t.mencoes) {
    const first = state.conta?.pessoa?.nome.split(' ')[0]
    if (!first || p.conversas.silenciadas.includes(a.conversaId)) return
    if (!new RegExp(`@${first}\\b`, 'iu').test(a.mensagem.texto)) return
    title = translate('client.notify.mentioned', { name: nome(a.mensagem.autorId) })
    body = a.mensagem.texto.slice(0, 140)
  }
  if (!title) return
  try {
    const n = new Notification(title, { body: body, tag: title })
    n.onclick = () => {
      window.focus()
      n.close()
    }
  } catch {}
}

function apply(a: Notice) {
  reactions(a)
  browserNotice(a)
  if (TOUCHES_INBOX.has(a.tipo) && (a.tipo !== 'execucao' || a.execucao.estado === 'failed')) reloadInbox()
  switch (a.tipo) {
    case 'agente':
      changePanel((p) => ({
        agentes: p.agentes.some((x) => x.id === a.agente.id)
          ? p.agentes.map((x) => (x.id === a.agente.id ? a.agente : x)).filter((x) => !x.arquivado)
          : [...p.agentes, a.agente],
      }))
      break
    case 'conversa':
      if (a.removida && state.ws) drafts.apagaDaConversa(state.ws, a.conversa.id)
      changePanel((p) => ({
        conversas: p.conversas.some((x) => x.id === a.conversa.id)
          ? p.conversas.map((x) => (x.id === a.conversa.id ? { ...x, ...a.conversa } : x))
          : [...p.conversas, a.conversa],
      }))
      break
    case 'mensagem': {
      if (a.mensagem.threadId) break
      const my = a.mensagem.autorTipo === 'person' && a.mensagem.autorId === state.conta?.pessoa?.id
      changePanel((p) => ({
        conversas: p.conversas.map((c) =>
          c.id === a.conversaId
            ? {
                ...c,
                ultimaEm: a.mensagem.criadoEm,
                previa: {
                  texto: a.mensagem.texto.slice(0, 160),
                  autorTipo: a.mensagem.autorTipo,
                  autorId: a.mensagem.autorId,
                },
                naoLidas: state.aberta === c.id || my ? 0 : (c.naoLidas ?? 0) + 1,
              }
            : c,
        ),
      }))
      break
    }
    case 'aprovacao':
      changePanel((p) => ({
        aprovacoes:
          a.aprovacao.estado === 'pending'
            ? [a.aprovacao, ...p.aprovacoes.filter((x) => x.id !== a.aprovacao.id)]
            : p.aprovacoes.filter((x) => x.id !== a.aprovacao.id),
      }))
      break
    case 'habilidade':
      changePanel((p) => ({
        habilidades: a.removida
          ? p.habilidades.filter((h) => h.id !== a.habilidade.id)
          : p.habilidades.some((h) => h.id === a.habilidade.id)
            ? p.habilidades.map((h) => (h.id === a.habilidade.id ? a.habilidade : h))
            : [...p.habilidades, a.habilidade],
      }))
      break
    case 'conexao':
      changePanel((p) => ({
        conexoes: a.removida
          ? p.conexoes.filter((c) => c.id !== a.conexao.id)
          : p.conexoes.some((c) => c.id === a.conexao.id)
            ? p.conexoes.map((c) => (c.id === a.conexao.id ? a.conexao : c))
            : [...p.conexoes, a.conexao],
      }))
      break
    case 'maquina':
      changePanel((p) => ({
        maquinas: a.removida
          ? p.maquinas.filter((m) => m.id !== a.maquina.id)
          : p.maquinas.some((m) => m.id === a.maquina.id)
            ? p.maquinas.map((m) => (m.id === a.maquina.id ? a.maquina : m))
            : [...p.maquinas, a.maquina],
        ...(a.removida
          ? { agentes: p.agentes.map((x) => (x.maquinaId === a.maquina.id ? { ...x, maquinaId: null } : x)) }
          : {}),
      }))
      break
    case 'tela':
      change((e) => ({ telas: { ...e.telas, [`${a.tela.maquinaId}:${a.tela.agenteId}`]: a.tela } }))
      break
    case 'setor':
      changePanel((p) => ({
        setores: (a.removido
          ? p.setores.filter((s) => s.id !== a.setor.id)
          : p.setores.some((s) => s.id === a.setor.id)
            ? p.setores.map((s) => (s.id === a.setor.id ? a.setor : s))
            : [...p.setores, a.setor]
        ).sort((x, y) => x.ordem - y.ordem || x.criadoEm - y.criadoEm),
        ...(a.removido
          ? { agentes: p.agentes.map((x) => (x.setorId === a.setor.id ? { ...x, setorId: null } : x)) }
          : {}),
      }))
      break
    case 'cargoTime':
      changePanel((p) => ({
        cargosTime: a.removido
          ? p.cargosTime.filter((c) => c.id !== a.cargo.id)
          : p.cargosTime.some((c) => c.id === a.cargo.id)
            ? p.cargosTime.map((c) => (c.id === a.cargo.id ? a.cargo : c))
            : [...p.cargosTime, a.cargo],
      }))
      break
    case 'membros':
    case 'workspace':
      reloadLogoPanel()
      break
    case 'proposta':
      changePanel((p) => ({
        propostas:
          a.proposta.estado === 'open'
            ? [a.proposta, ...(p.propostas ?? []).filter((x) => x.id !== a.proposta.id)]
            : (p.propostas ?? []).filter((x) => x.id !== a.proposta.id),
      }))
      break
    case 'execucao':
      change((e) => {
        const x = { ...e.execucoes }
        if (['ready', 'failed', 'stopped'].includes(a.execucao.estado)) delete x[a.execucao.id]
        else x[a.execucao.id] = a.execucao
        return { execucoes: x }
      })
      break
  }
  for (const o of noticeListeners) o(a)
}

let source: EventSource | null = null

export async function openWorkspace(ws: string) {
  if (state.ws === ws && state.painel) return
  source?.close()
  change(() => ({ ws, painel: null, execucoes: {}, caixa: null, prefs: null }))
  const [panel, active, preferences] = await Promise.all([
    api.painel(ws),
    api.execucoes(ws, 'queued,running,waiting'),
    api.preferencias(ws).catch(() => null),
  ])
  change(() => ({
    painel: panel,
    prefs: preferences,
    execucoes: Object.fromEntries(active.map((x) => [x.id, x])),
  }))
  pruneDrafts(ws, panel)
  reloadInbox(true)
  escuta(ws)
}

function escuta(ws: string) {
  source?.close()
  source = new EventSource(`/api/w/${ws}/events`)
  source.addEventListener('aviso', (ev) => apply(JSON.parse((ev as MessageEvent).data) as Notice))
  source.addEventListener('pronto', () => {
    if (state.conexao === 'caiu') reload()
    change(() => ({ conexao: 'ligada' }))
  })
  source.onerror = () => change(() => ({ conexao: 'caiu' }))
}

export function reconnect() {
  if (state.ws && source) escuta(state.ws)
}

let panelClock: ReturnType<typeof setTimeout> | undefined
function reloadLogoPanel() {
  clearTimeout(panelClock)
  panelClock = setTimeout(() => reload().catch(() => {}), 400)
}

export async function reload() {
  const ws = state.ws
  if (!ws) return
  const panel = await api.painel(ws)
  change(() => ({ painel: panel }))
  pruneDrafts(ws, panel)
}

function pruneDrafts(ws: string, panel: Panel) {
  const eu = state.conta?.pessoa?.id
  if (eu) drafts.podaSemAcesso(eu, ws, new Set(panel.conversas.map((c) => c.id)))
}

export function closeWorkspace() {
  source?.close()
  source = null
  change(() => ({ ws: null, painel: null, execucoes: {}, conexao: 'nenhuma' }))
}

export const pendingOf = (approvals: Approval[], conversationId: string) =>
  approvals.filter((a) => a.conversaId === conversationId)

export const useCan = (p: Permission) => useEstado((e) => e.painel?.permissoes.includes(p) ?? false)
export const can = (p: Permission) => state.painel?.permissoes.includes(p) ?? false
