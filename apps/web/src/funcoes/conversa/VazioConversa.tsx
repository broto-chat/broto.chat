import type { Agent, Skill } from '@broto/types'
import { useT } from '../../comum/i18n'
import { Broto } from '../../primitivas/Broto'
import { CartaoComPonteiro } from '../../primitivas/CartaoComPonteiro'
import { Icone } from '../../primitivas/Icone'
import { sugestoesPara } from './sugestoes'

export function VazioConversa({
  agente,
  habilidades,
  digitando,
  envia,
}: {
  agente: Agent
  habilidades: Skill[]
  digitando: boolean
  envia: (texto: string) => void
}) {
  const { t } = useT()
  return (
    <CartaoComPonteiro agente={agente} className="vazio-agente">
      <Broto
        cor={agente.cor}
        estado={agente.estado}
        expressao={digitando ? 'attentif' : agente.expressao}
        olhar={digitando ? 'baixo' : undefined}
        agenteId={agente.id}
        tamanho={88}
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
        {sugestoesPara(agente).map((s) => (
          <button key={s} type="button" className="sugestao" onClick={() => envia(s)}>
            {s}
          </button>
        ))}
        {habilidades
          .filter((h) => !h.agenteId || h.agenteId === agente.id)
          .slice(0, 2)
          .map((h) => (
            <button key={h.id} type="button" className="sugestao" onClick={() => envia(`/${h.nome}`)}>
              <Icone nome="raio" tamanho={12} /> /{h.nome}
            </button>
          ))}
      </div>
    </CartaoComPonteiro>
  )
}
