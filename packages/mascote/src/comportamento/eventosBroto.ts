import { type Aviso, type Conversa, type Execucao, gestoDeEntrada, PASSOS_ENTREGA_GRANDE } from '@broto/tipos'

export interface DepsEventos {
  reage: (agenteId: string, reacao: string) => void
  espia: (agenteId: string) => void
  aberta: () => string | null
  conversa: (id: string) => Pick<Conversa, 'agenteId'> | undefined
}

const entrada = (estado: Parameters<typeof gestoDeEntrada>[0], op?: { pequena?: boolean }) =>
  gestoDeEntrada(estado, op) as string

export function criarEventos(deps: DepsEventos) {
  const exec = new Map<string, Execucao['estado']>()
  const visto = new Set<string>()

  const reageUmaVez = (chave: string, valor: string, agenteId: string | null | undefined, reacao: string) => {
    if (!agenteId || visto.has(`${chave}|${valor}`)) return
    if (visto.size > 2000) visto.clear()
    visto.add(`${chave}|${valor}`)
    deps.reage(agenteId, reacao)
  }

  function execucao(e: Execucao) {
    const antes = exec.get(e.id)
    if (exec.size > 1000) exec.clear()
    exec.set(e.id, e.estado)
    const vistaPelaPrimeiraVezJaAdiante =
      antes === undefined && e.estado !== 'queued' && e.estado !== 'running'
    if (vistaPelaPrimeiraVezJaAdiante || antes === e.estado) return
    switch (e.estado) {
      case 'running':
        if (antes === undefined || antes === 'queued') deps.reage(e.agenteId, entrada('trabalhando'))
        break
      case 'waiting':
        deps.reage(e.agenteId, entrada('pedido'))
        break
      case 'ready':
        deps.reage(e.agenteId, entrada('terminou', { pequena: e.passos.length < PASSOS_ENTREGA_GRANDE }))
        break
      case 'failed':
        deps.reage(e.agenteId, entrada('erro'))
        break
      case 'stopped':
        deps.reage(e.agenteId, 'suspira')
        break
    }
  }

  return {
    processa(a: Aviso) {
      switch (a.tipo) {
        case 'mensagem': {
          const m = a.mensagem
          if (m.autorTipo !== 'pessoa' || m.threadId || deps.aberta() === a.conversaId) break
          reageUmaVez(`ms:${m.id}`, 'ok', deps.conversa(a.conversaId)?.agenteId, 'chegou-mensagem')
          break
        }
        case 'execucao':
          execucao(a.execucao)
          break
        case 'aprovacao': {
          const ap = a.aprovacao
          if (ap.estado === 'pending') reageUmaVez(`ap:${ap.id}`, 'pending', ap.agenteId, entrada('pedido'))
          else if (ap.estado === 'approved') reageUmaVez(`ap:${ap.id}`, 'ok', ap.agenteId, 'concorda')
          else if (ap.estado === 'declined') reageUmaVez(`ap:${ap.id}`, 'nao', ap.agenteId, 'encolhe')
          break
        }
        case 'memoria':
          if (!a.removida && a.memoria.estado === 'active')
            reageUmaVez(`me:${a.memoria.id}`, 'ok', a.memoria.agenteId, 'olha-diagonal')
          break
        case 'tarefa':
          if (a.tarefa.estado === 'done') {
            if (!visto.has(`ta:${a.tarefa.id}|feita`)) deps.espia(a.tarefa.agenteId ?? '')
            reageUmaVez(`ta:${a.tarefa.id}`, 'feita', a.tarefa.agenteId, 'pulinho')
          } else visto.delete(`ta:${a.tarefa.id}|feita`)
          break
        case 'entrega':
          if (!visto.has(`en:${a.entrega.id}|ok`)) deps.espia(a.entrega.agenteId)
          reageUmaVez(`en:${a.entrega.id}`, 'ok', a.entrega.agenteId, entrada('terminou'))
          break
        case 'delegacao':
          reageUmaVez(`de:${a.delegacao.id}`, 'ok', a.delegacao.paraAgenteId, 'inclina-curioso')
          break
      }
    },
  }
}
