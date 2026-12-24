import { BIG_DELIVERY_STEPS, type Conversation, entryGesture, type Notice, type Run } from '@broto/types'

export interface DepsEvents {
  reage: (agentId: string, reaction: string) => void
  espia: (agentId: string) => void
  aberta: () => string | null
  conversa: (id: string) => Pick<Conversation, 'agenteId'> | undefined
}

const entry = (state: Parameters<typeof entryGesture>[0], op?: { pequena?: boolean }) =>
  entryGesture(state, op) as string

export function createEvents(deps: DepsEvents) {
  const exec = new Map<string, Run['estado']>()
  const seen = new Set<string>()

  const reactOnce = (key: string, value: string, agentId: string | null | undefined, reaction: string) => {
    if (!agentId || seen.has(`${key}|${value}`)) return
    if (seen.size > 2000) seen.clear()
    seen.add(`${key}|${value}`)
    deps.reage(agentId, reaction)
  }

  function getRun(e: Run) {
    const before = exec.get(e.id)
    if (exec.size > 1000) exec.clear()
    exec.set(e.id, e.estado)
    const seenForTheFirstTimeAlready = before === undefined && e.estado !== 'queued' && e.estado !== 'running'
    if (seenForTheFirstTimeAlready || before === e.estado) return
    switch (e.estado) {
      case 'running':
        if (before === undefined || before === 'queued') deps.reage(e.agenteId, entry('working'))
        break
      case 'waiting':
        deps.reage(e.agenteId, entry('request'))
        break
      case 'ready':
        deps.reage(e.agenteId, entry('finished', { pequena: e.passos.length < BIG_DELIVERY_STEPS }))
        break
      case 'failed':
        deps.reage(e.agenteId, entry('error'))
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
          if (app.estado === 'pending') reactOnce(`ap:${app.id}`, 'pending', app.agenteId, entry('request'))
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
          reactOnce(`en:${a.entrega.id}`, 'ok', a.entrega.agenteId, entry('finished'))
          break
        case 'delegacao':
          reactOnce(`de:${a.delegacao.id}`, 'ok', a.delegacao.paraAgenteId, 'inclina-curioso')
          break
      }
    },
  }
}
