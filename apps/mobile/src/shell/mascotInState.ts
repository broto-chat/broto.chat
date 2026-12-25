import { createEvents } from '@broto/mascot/comportamento'
import { leEstado } from '../client/state'
import { ligaReacoes } from '../client/session'
import { espiadinha, reage } from '../primitives/liveBroto'

export function ligaMascoteNoEstado() {
  let aberta: string | null = null
  const eventos = createEvents({
    reage: (agenteId, reacao) => reage(agenteId, reacao),
    espia: espiadinha,
    aberta: () => aberta,
    conversa: (id) => leEstado().conversas.find((c) => c.id === id),
  })
  ligaReacoes((a, conversaAberta) => {
    aberta = conversaAberta
    eventos.processa(a)
  })
}
