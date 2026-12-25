import { createEvents } from '@broto/mascot/comportamento'
import { enableReactions } from '../client/session'
import { readState } from '../client/state'
import { peek, react } from '../primitives/liveBroto'

export function enableMascotInState() {
  let openItem: string | null = null
  const events = createEvents({
    reage: (agentId, reaction) => react(agentId, reaction),
    espia: peek,
    aberta: () => openItem,
    conversa: (id) => readState().conversas.find((c) => c.id === id),
  })
  enableReactions((a, openConversation) => {
    openItem = openConversation
    events.processa(a)
  })
}
