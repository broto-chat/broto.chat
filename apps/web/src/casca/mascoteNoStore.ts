import { createEvents } from '@broto/mascot/comportamento'
import { current, enableReactions } from '../cliente/store'
import { espiadinha, reage } from '../primitivas/Broto'

export function ligaMascoteAoStore() {
  const eventos = createEvents({
    reage: (agenteId, reacao) => reage(agenteId, reacao),
    espia: espiadinha,
    aberta: () => current().aberta,
    conversa: (id) => current().painel?.conversas.find((c) => c.id === id),
  })
  enableReactions((a) => eventos.processa(a))
}
