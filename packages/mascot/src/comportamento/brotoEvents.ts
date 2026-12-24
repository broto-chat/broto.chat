import type { Conversation, Notice, Run } from '@broto/types'

export const LONG_REQUEST = 300
export const LIST_STEPS = 3
export const STEPS_CELEBRATE = 8
export const RELIEF_WINDOW_MS = 10 * 60 * 1000

export interface DepsEvents {
  reage: (agentId: string, reaction: string) => void
  espia: (agentId: string) => void
  aberta: () => string | null
  conversa: (id: string) => Pick<Conversation, 'agenteId'> | undefined
  agora?: () => number
}

interface Memory {
  estado: Run['estado']
  passos: number
  falhas: number
}

export function createEvents(deps: DepsEvents) {
  const now = deps.agora ?? (() => Date.now())
  const exec = new Map<string, Memory>()
  const seen = new Set<string>()
  const failedIn = new Map<string, number>()

  const reactOnce = (key: string, value: string, agentId: string | null | undefined, reaction: string) => {
    if (!agentId || seen.has(`${key}|${value}`)) return
    if (seen.size > 2000) seen.clear()
    seen.add(`${key}|${value}`)
    deps.reage(agentId, reaction)
  }

  function getRun(e: Run) {
    const before = exec.get(e.id)
    const failures = e.passos.filter((p) => p.estado === 'falhou').length
    const memNow: Memory = { estado: e.estado, passos: e.passos.length, falhas: failures }
    if (exec.size > 1000) exec.clear()
    exec.set(e.id, memNow)
    if (e.conversaId && failures > (before?.falhas ?? 0)) failedIn.set(e.conversaId, now())
    const seenForTheFirstTimeAlready = !before && e.estado !== 'queued' && e.estado !== 'running'
    if (seenForTheFirstTimeAlready) return
    if (before && before.estado === e.estado) {
      if (e.estado === 'running') {
        if (failures > before.falhas) deps.reage(e.agenteId, 'ops')
        else if (Math.floor(memNow.passos / LIST_STEPS) > Math.floor(before.passos / LIST_STEPS))
          deps.reage(e.agenteId, 'confere-lista')
      }
      return
    }
    switch (e.estado) {
      case 'running':
        if (!before || before.estado === 'queued')
          deps.reage(e.agenteId, e.pedido.length > LONG_REQUEST ? 'respira-fundo' : 'pensa-rapido')
        break
      case 'waiting':
        deps.reage(e.agenteId, 'espera-resposta')
        break
      case 'ready': {
        const t = e.conversaId ? failedIn.get(e.conversaId) : undefined
        const recovered = failures > 0 || (t !== undefined && now() - t < RELIEF_WINDOW_MS)
        deps.reage(
          e.agenteId,
          recovered ? 'aliviado' : e.passos.length >= STEPS_CELEBRATE ? 'comemora' : 'enviou',
        )
        break
      }
      case 'failed':
        if (e.conversaId) failedIn.set(e.conversaId, now())
        deps.reage(e.agenteId, 'murcha')
        break
      case 'stopped':
        deps.reage(e.agenteId, 'suspira')
        break
    }
  }

  return {
    processa(a: Notice) {
      switch (a.tipo) {
        case 'mensagem': {
          const m = a.mensagem
          if (m.autorTipo !== 'person' || m.threadId || deps.aberta() === a.conversaId) break
          reactOnce(`ms:${m.id}`, 'ok', deps.conversa(a.conversaId)?.agenteId, 'chegou-mensagem')
          break
        }
        case 'execucao':
          getRun(a.execucao)
          break
        case 'aprovacao': {
          const app = a.aprovacao
          if (app.estado === 'pending') reactOnce(`ap:${app.id}`, 'pending', app.agenteId, 'espera-resposta')
          else if (app.estado === 'approved') reactOnce(`ap:${app.id}`, 'ok', app.agenteId, 'concorda')
          else if (app.estado === 'declined') reactOnce(`ap:${app.id}`, 'nao', app.agenteId, 'encolhe')
          break
        }
        case 'memoria':
          if (!a.removida && a.memoria.estado === 'active')
            reactOnce(`me:${a.memoria.id}`, 'ok', a.memoria.agenteId, 'olha-diagonal')
          break
        case 'tarefa':
          if (a.tarefa.estado === 'done') {
            if (!seen.has(`ta:${a.tarefa.id}|feita`)) deps.espia(a.tarefa.agenteId ?? '')
            reactOnce(`ta:${a.tarefa.id}`, 'feita', a.tarefa.agenteId, 'pulinho')
          } else seen.delete(`ta:${a.tarefa.id}|feita`)
          break
        case 'entrega':
          if (!seen.has(`en:${a.entrega.id}|ok`)) deps.espia(a.entrega.agenteId)
          reactOnce(`en:${a.entrega.id}`, 'ok', a.entrega.agenteId, 'orgulhoso')
          break
        case 'delegacao':
          reactOnce(`de:${a.delegacao.id}`, 'ok', a.delegacao.paraAgenteId, 'inclina-curioso')
          break
      }
    },
  }
}
