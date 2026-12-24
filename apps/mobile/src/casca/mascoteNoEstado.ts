import { createEvents } from '@broto/mascote/comportamento'
import { leEstado } from '../cliente/estado'
import { ligaReacoes } from '../cliente/sessao'
import { espiadinha, reage } from '../primitivas/brotoVivo'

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
