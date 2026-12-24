import { createEvents } from '@broto/mascot/comportamento'
import { current, enableReactions } from '../client/store'
import { peek, react } from '../primitives/Broto'

export function enableMascotOnStore() {
  const events = createEvents({
    reage: (agentId, reaction) => react(agentId, reaction),
    espia: peek,
    aberta: () => current().aberta,
    conversa: (id) => current().painel?.conversas.find((c) => c.id === id),
  })
  enableReactions((a) => events.processa(a))
}
