import type { Agent, Skill } from '@broto/types'
import { useT } from '../../common/i18n'
import { Broto } from '../../primitives/Broto'
import { CardWithPointer } from '../../primitives/CardWithPointer'
import { Icon } from '../../primitives/Icon'
import { suggestionsFor } from './suggestions'

export function EmptyConversation({
  agente,
  habilidades,
  digitando,
  envia,
}: {
  agente: Agent
  habilidades: Skill[]
  digitando: boolean
  envia: (text: string) => void
}) {
  const { t } = useT()
  return (
    <CardWithPointer agente={agente} className="vazio-agente">
      <Broto
        cor={agente.cor}
        estado={agente.estado}
        expressao={digitando ? 'attentif' : agente.expressao}
        olhar={digitando ? 'baixo' : undefined}
        agenteId={agente.id}
        tamanho={96}
        seguir={!digitando}
        interativo
        reacao="piscadinha"
      />
      <h2>
        {t('chat.empty.ready', { nome: agente.nome })}{' '}
        {t('chat.empty.askAndWatch', {
          nome: agente.nome.length > 10 ? t('chat.empty.theAgent') : agente.nome,
        })}
      </h2>
      <p className="discreto">{agente.funcao || t('chat.empty.defaultRole')}</p>
      <div className="vazio-sugestoes">
        {suggestionsFor(agente).map((s) => (
          <button key={s} type="button" className="sugestao" onClick={() => envia(s)}>
            {s}
          </button>
        ))}
        {habilidades
          .filter((h) => !h.agenteId || h.agenteId === agente.id)
          .slice(0, 2)
          .map((h) => (
            <button key={h.id} type="button" className="sugestao" onClick={() => envia(`/${h.nome}`)}>
              <Icon nome="raio" tamanho={12} /> /{h.nome}
            </button>
          ))}
      </div>
    </CardWithPointer>
  )
}
