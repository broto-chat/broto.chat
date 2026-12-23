import type {
  Aprovacao,
  Aviso,
  EstadoExecucao,
  EstadoTela,
  Execucao,
  Permissao,
  Preferencias,
} from '@broto/tipos'
import { traduz } from '@broto/tipos'
import { useSyncExternalStore } from 'react'
import { api, type Caixa, type Conta, type Painel } from './api'
import { rascunhos } from './rascunhoNoAparelho'
import { type Fonte, type MotivoRecarga, TempoReal } from './tempoReal'

export interface Estado {
  conta: Conta | null
  ws: string | null
  painel: Painel | null
  execucoes: Record<string, Execucao>
  aberta: string | null
  conexao: 'ligada' | 'caiu' | 'nenhuma'
  caixa: Caixa | null
  telas: Record<string, EstadoTela>
  prefs: Preferencias | null
}

let estado: Estado = {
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
const ouvintes = new Set<() => void>()
const ouvintesAviso = new Set<(a: Aviso) => void>()
const ouvintesRecarga = new Set<(motivo: MotivoRecarga) => void>()

export const pega = () => estado
export function muda(f: (e: Estado) => Partial<Estado>) {
  estado = { ...estado, ...f(estado) }
  for (const o of ouvintes) o()
}

export function useEstado<T>(sel: (e: Estado) => T): T {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => sel(estado),
    () => sel(estado),
  )
}

export function ouveEstado(f: () => void) {
  ouvintes.add(f)
  return () => {
    ouvintes.delete(f)
  }
}

export function ouveAvisos(f: (a: Aviso) => void) {
  ouvintesAviso.add(f)
  return () => {
    ouvintesAviso.delete(f)
  }
}

export function ouveRecarga(f: (motivo: MotivoRecarga) => void) {
  ouvintesRecarga.add(f)
  return () => {
    ouvintesRecarga.delete(f)
  }
}

const mudaPainel = (f: (p: Painel) => Partial<Painel>) =>
  muda((e) => (e.painel ? { painel: { ...e.painel, ...f(e.painel) } } : {}))

let reacoes: (a: Aviso) => void = () => {}
export function ligaReacoes(f: (a: Aviso) => void) {
  reacoes = f
}

let relogioCaixa: ReturnType<typeof setTimeout> | undefined
export function recarregaCaixa(ja = false) {
  clearTimeout(relogioCaixa)
  relogioCaixa = setTimeout(
    () => {
      const ws = estado.ws
      if (!ws) return
      api
        .caixa(ws)
        .then((caixa) => estado.ws === ws && muda(() => ({ caixa })))
        .catch(() => {})
    },
    ja ? 0 : 700,
  )
}
const MEXE_NA_CAIXA = new Set(['aprovacao', 'mensagem', 'execucao', 'entrega', 'tarefa', 'pagina'])

export async function mudaPrefs(f: (p: Preferencias) => Preferencias) {
  const ws = estado.ws
  const antes = estado.prefs
  if (!ws || !antes) return
  const novas = f(antes)
  muda(() => ({ prefs: novas }))
  await api.salvaPreferencias(ws, novas).catch(() => muda(() => ({ prefs: antes })))
}

export const alternaConversa = (lista: keyof Preferencias['conversas'], id: string) =>
  mudaPrefs((p) => {
    const atual = p.conversas[lista]
    return {
      ...p,
      conversas: {
        ...p.conversas,
        [lista]: atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id],
      },
    }
  })

function emSilencio(p: Preferencias) {
  const s = p.notificacoes.silencio
  if (!s) return false
  const fuso = estado.painel?.workspace.ajustes.fuso
  const agora = new Date().toLocaleTimeString('en-GB', { timeZone: fuso, hour: '2-digit', minute: '2-digit' })
  return s.de <= s.ate ? agora >= s.de && agora < s.ate : agora >= s.de || agora < s.ate
}

function avisoDoNavegador(a: Aviso) {
  const p = estado.prefs
  if (!p?.notificacoes.navegador || typeof Notification === 'undefined') return
  const fora = document.hidden || (a.tipo === 'reuniao-comecando' && !document.hasFocus())
  if (Notification.permission !== 'granted' || !fora || emSilencio(p)) return
  const nome = (id: string | null | undefined) =>
    estado.painel?.agentes.find((x) => x.id === id)?.nome ?? traduz('client.notify.anAgent')
  const t = p.notificacoes.tipos
  let titulo = ''
  let corpo = ''
  if (a.tipo === 'aprovacao' && a.aprovacao.estado === 'pending' && t.aprovacoes) {
    titulo = traduz('client.notify.asksOk', { name: nome(a.aprovacao.agenteId) })
    corpo = a.aprovacao.titulo
  } else if (a.tipo === 'execucao' && a.execucao.estado === 'failed' && t.falhas) {
    titulo = traduz('client.notify.failed', { name: nome(a.execucao.agenteId) })
    corpo = a.execucao.titulo
  } else if (a.tipo === 'reuniao-comecando') {
    titulo = traduz('client.notify.meetingStarts', { title: a.evento.titulo })
    corpo = traduz('client.notify.meetingBody')
  } else if (a.tipo === 'entrega' && t.entregas) {
    titulo = traduz('client.notify.delivered', { name: nome(a.entrega.agenteId) })
    corpo = a.entrega.titulo
  } else if (a.tipo === 'mensagem' && a.mensagem.autorTipo === 'agente' && t.mencoes) {
    const primeiro = estado.conta?.pessoa?.nome.split(' ')[0]
    if (!primeiro || p.conversas.silenciadas.includes(a.conversaId)) return
    if (!new RegExp(`@${primeiro}\\b`, 'iu').test(a.mensagem.texto)) return
    titulo = traduz('client.notify.mentioned', { name: nome(a.mensagem.autorId) })
    corpo = a.mensagem.texto.slice(0, 140)
  }
  if (!titulo) return
  try {
    const n = new Notification(titulo, { body: corpo, tag: titulo })
    n.onclick = () => {
      window.focus()
      n.close()
    }
  } catch {}
}

function aplica(a: Aviso) {
  reacoes(a)
  avisoDoNavegador(a)
  if (MEXE_NA_CAIXA.has(a.tipo) && (a.tipo !== 'execucao' || a.execucao.estado === 'failed')) recarregaCaixa()
  switch (a.tipo) {
    case 'agente':
      mudaPainel((p) => ({
        agentes: p.agentes.some((x) => x.id === a.agente.id)
          ? p.agentes.map((x) => (x.id === a.agente.id ? a.agente : x)).filter((x) => !x.arquivado)
          : [...p.agentes, a.agente],
      }))
      break
    case 'conversa':
      if (a.removida && estado.ws) rascunhos.apagaDaConversa(estado.ws, a.conversa.id)
      mudaPainel((p) => ({
        conversas: p.conversas.some((x) => x.id === a.conversa.id)
          ? p.conversas.map((x) => (x.id === a.conversa.id ? { ...x, ...a.conversa } : x))
          : [...p.conversas, a.conversa],
      }))
      break
    case 'mensagem': {
      if (a.mensagem.threadId) break
      const minha = a.mensagem.autorTipo === 'pessoa' && a.mensagem.autorId === estado.conta?.pessoa?.id
      mudaPainel((p) => ({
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
                naoLidas: estado.aberta === c.id || minha ? 0 : (c.naoLidas ?? 0) + 1,
              }
            : c,
        ),
      }))
      break
    }
    case 'aprovacao':
      mudaPainel((p) => ({
        aprovacoes:
          a.aprovacao.estado === 'pending'
            ? [a.aprovacao, ...p.aprovacoes.filter((x) => x.id !== a.aprovacao.id)]
            : p.aprovacoes.filter((x) => x.id !== a.aprovacao.id),
      }))
      break
    case 'habilidade':
      mudaPainel((p) => ({
        habilidades: a.removida
          ? p.habilidades.filter((h) => h.id !== a.habilidade.id)
          : p.habilidades.some((h) => h.id === a.habilidade.id)
            ? p.habilidades.map((h) => (h.id === a.habilidade.id ? a.habilidade : h))
            : [...p.habilidades, a.habilidade],
      }))
      break
    case 'conexao':
      mudaPainel((p) => ({
        conexoes: a.removida
          ? p.conexoes.filter((c) => c.id !== a.conexao.id)
          : p.conexoes.some((c) => c.id === a.conexao.id)
            ? p.conexoes.map((c) => (c.id === a.conexao.id ? a.conexao : c))
            : [...p.conexoes, a.conexao],
      }))
      break
    case 'maquina':
      mudaPainel((p) => ({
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
      muda((e) => ({ telas: { ...e.telas, [`${a.tela.maquinaId}:${a.tela.agenteId}`]: a.tela } }))
      break
    case 'setor':
      mudaPainel((p) => ({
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
      mudaPainel((p) => ({
        cargosTime: a.removido
          ? p.cargosTime.filter((c) => c.id !== a.cargo.id)
          : p.cargosTime.some((c) => c.id === a.cargo.id)
            ? p.cargosTime.map((c) => (c.id === a.cargo.id ? a.cargo : c))
            : [...p.cargosTime, a.cargo],
      }))
      break
    case 'membros':
    case 'workspace':
      recarregaPainelLogo()
      break
    case 'proposta':
      mudaPainel((p) => ({
        propostas:
          a.proposta.estado === 'open'
            ? [a.proposta, ...(p.propostas ?? []).filter((x) => x.id !== a.proposta.id)]
            : (p.propostas ?? []).filter((x) => x.id !== a.proposta.id),
      }))
      break
    case 'execucao':
      muda((e) => {
        const x = { ...e.execucoes }
        if (['ready', 'failed', 'stopped'].includes(a.execucao.estado)) delete x[a.execucao.id]
        else x[a.execucao.id] = a.execucao
        return { execucoes: x }
      })
      break
  }
  for (const o of ouvintesAviso) o(a)
}

let tempoReal: TempoReal | null = null

export async function abreWorkspace(ws: string) {
  if (estado.ws === ws && estado.painel) return
  tempoReal?.fecha()
  tempoReal = null
  muda(() => ({ ws, painel: null, execucoes: {}, caixa: null, prefs: null }))
  const [painel, ativas, prefs] = await Promise.all([
    api.painel(ws),
    api.execucoes(ws, EM_CURSO),
    api.preferencias(ws).catch(() => null),
  ])
  if (estado.ws !== ws) return
  muda(() => ({ painel, prefs, execucoes: Object.fromEntries(ativas.map((x) => [x.id, x])) }))
  podaRascunhos(ws, painel)
  recarregaCaixa(true)
  tempoReal = new TempoReal(`/api/w/${ws}/events`, {
    abre: (url) => new EventSource(url) as Fonte,
    aviso: aplica,
    conexao: (conexao) => muda(() => ({ conexao })),
    recarga: (motivo) => recarregaTudo(ws, motivo),
  })
  tempoReal.liga()
}

const EM_CURSO = (['queued', 'running', 'waiting'] satisfies EstadoExecucao[]).join(',')

function recarregaTudo(ws: string, motivo: MotivoRecarga) {
  recarrega().catch(() => {})
  api
    .execucoes(ws, EM_CURSO)
    .then(
      (ativas) =>
        estado.ws === ws && muda(() => ({ execucoes: Object.fromEntries(ativas.map((x) => [x.id, x])) })),
    )
    .catch(() => {})
  recarregaCaixa(true)
  for (const f of ouvintesRecarga) {
    try {
      f(motivo)
    } catch {}
  }
}

let relogioPainel: ReturnType<typeof setTimeout> | undefined
function recarregaPainelLogo() {
  clearTimeout(relogioPainel)
  relogioPainel = setTimeout(() => recarrega().catch(() => {}), 400)
}

export async function recarrega() {
  const ws = estado.ws
  if (!ws) return
  const painel = await api.painel(ws)
  if (estado.ws !== ws) return
  muda(() => ({ painel }))
  podaRascunhos(ws, painel)
}

function podaRascunhos(ws: string, painel: Painel) {
  const eu = estado.conta?.pessoa?.id
  if (eu) rascunhos.podaSemAcesso(eu, ws, new Set(painel.conversas.map((c) => c.id)))
}

export function fechaWorkspace() {
  tempoReal?.fecha()
  tempoReal = null
  muda(() => ({ ws: null, painel: null, execucoes: {}, conexao: 'nenhuma' }))
}

export const pendentesDe = (aprovacoes: Aprovacao[], conversaId: string) =>
  aprovacoes.filter((a) => a.conversaId === conversaId)

export const usePode = (p: Permissao) => useEstado((e) => e.painel?.permissoes.includes(p) ?? false)
export const pode = (p: Permissao) => estado.painel?.permissoes.includes(p) ?? false
