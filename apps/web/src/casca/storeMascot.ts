import { createEvents } from '@broto/mascot/comportamento'
import { current, enableReactions } from '../cliente/store'
import { peek, react } from '../primitivas/Broto'

export function enableMascotOnStore() {
  const events = createEvents({
    reage: (agentId, reaction) => react(agentId, reaction),
    espia: peek,
    aberta: () => current().aberta,
    conversa: (id) => current().painel?.conversas.find((c) => c.id === id),
  })
  enableReactions((a) => events.processa(a))
}
