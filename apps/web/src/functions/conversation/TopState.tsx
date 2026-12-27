import type { Agent } from '@broto/types'
import { useAppState } from '../../client/store'
import { agentSituation, type Tom } from '../../common/agentSituation'
import { useT } from '../../common/i18n'
import { requestsByAgent } from '../../common/requests'
import { duration } from '../../primitives/base'

export function StateBody({ agent, tom }: { agent: Agent; tom: Tom }) {
  const { t } = useT()
  if (tom === 'atencao') return <span className="conversa-topo-estado pede">{t('chat.header.waiting')}</span>
  if (tom === 'ao-vivo')
    return (
      <span className="conversa-topo-estado vivo">
        {t('agent.profile.workingFor', { time: duration(agent.estadoDesde) })}
      </span>
    )
  return null
}

export function TopState({ agent }: { agent: Agent }) {
  const { t } = useT()
  const items = useAppState((e) => e.caixa?.itens)
  const approvals = useAppState((e) => e.painel?.aprovacoes)
  const request = requestsByAgent(items, approvals ?? []).get(agent.id)
  if (agent.pausado) return <span className="conversa-topo-funcao">{t('chat.header.paused')}</span>
  return <StateBody agent={agent} tom={agentSituation(agent, request).tom} />
}
