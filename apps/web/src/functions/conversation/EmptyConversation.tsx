import type { Agent, Skill } from '@broto/types'
import { useT } from '../../common/i18n'
import { Broto } from '../../primitives/Broto'
import { CardWithPointer } from '../../primitives/CardWithPointer'
import { Icon } from '../../primitives/Icon'
import { suggestionsFor } from './suggestions'

export function EmptyConversation({
  agent,
  skills,
  typing,
  onSend,
}: {
  agent: Agent
  skills: Skill[]
  typing: boolean
  onSend: (text: string) => void
}) {
  const { t } = useT()
  return (
    <CardWithPointer agent={agent} className="vazio-agente">
      <Broto
        color={agent.cor}
        state={agent.estado}
        expression={typing ? 'attentif' : agent.expressao}
        look={typing ? 'baixo' : undefined}
        agentId={agent.id}
        size={96}
        follow={!typing}
        interactive
        reaction="piscadinha"
      />
      <h2>
        {t('chat.empty.ready', { nome: agent.nome })}{' '}
        {t('chat.empty.askAndWatch', {
          nome: agent.nome.length > 10 ? t('chat.empty.theAgent') : agent.nome,
        })}
      </h2>
      <p className="discreto">{agent.funcao || t('chat.empty.defaultRole')}</p>
      <div className="vazio-sugestoes">
        {suggestionsFor(agent).map((s) => (
          <button key={s} type="button" className="sugestao" onClick={() => onSend(s)}>
            {s}
          </button>
        ))}
        {skills
          .filter((h) => !h.agenteId || h.agenteId === agent.id)
          .slice(0, 2)
          .map((h) => (
            <button key={h.id} type="button" className="sugestao" onClick={() => onSend(`/${h.nome}`)}>
              <Icon name="raio" size={12} /> /{h.nome}
            </button>
          ))}
      </div>
    </CardWithPointer>
  )
}
