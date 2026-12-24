import type { Agent } from '@broto/types'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { pedidosPorAgente } from '../../comum/pedidos'
import { situacaoDoAgente, type Tom } from '../../comum/situacaoDoAgente'
import { duracao } from '../../primitivas/base'

export function CorpoDoEstado({ agente, tom }: { agente: Agent; tom: Tom }) {
  const { t } = useT()
  if (tom === 'atencao') return <span className="conversa-topo-estado pede">{t('chat.header.waiting')}</span>
  if (tom === 'ao-vivo')
    return (
      <span className="conversa-topo-estado vivo">
        {t('agent.profile.workingFor', { time: duracao(agente.estadoDesde) })}
      </span>
    )
  return null
}

export function EstadoNoTopo({ agente }: { agente: Agent }) {
  const itens = useEstado((e) => e.caixa?.itens)
  const aprovacoes = useEstado((e) => e.painel?.aprovacoes)
  const pedido = pedidosPorAgente(itens, aprovacoes ?? []).get(agente.id)
  return <CorpoDoEstado agente={agente} tom={situacaoDoAgente(agente, pedido).tom} />
}
