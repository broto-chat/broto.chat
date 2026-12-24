import type { Agent } from '@broto/types'
import { useEstado } from '../../cliente/store'
import { agentSituation, type Tom } from '../../comum/agentSituation'
import { useT } from '../../comum/i18n'
import { requestsByAgent } from '../../comum/requests'
import { duration } from '../../primitivas/base'

export function CorpoDoEstado({ agente, tom }: { agente: Agent; tom: Tom }) {
  const { t } = useT()
  if (tom === 'atencao') return <span className="conversa-topo-estado pede">{t('chat.header.waiting')}</span>
  if (tom === 'ao-vivo')
    return (
      <span className="conversa-topo-estado vivo">
        {t('agent.profile.workingFor', { time: duration(agente.estadoDesde) })}
      </span>
    )
  return null
}

export function EstadoNoTopo({ agente }: { agente: Agent }) {
  const itens = useEstado((e) => e.caixa?.itens)
  const aprovacoes = useEstado((e) => e.painel?.aprovacoes)
  const pedido = requestsByAgent(itens, aprovacoes ?? []).get(agente.id)
  return <CorpoDoEstado agente={agente} tom={agentSituation(agente, pedido).tom} />
}
