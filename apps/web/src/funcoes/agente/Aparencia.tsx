import { type Agente as Ag, CHAPEUS_BROTO, CORES_BROTO, NOME_CHAPEU } from '@broto/tipos'
import { corBroto } from '@broto/tokens'
import { useCallback, useRef } from 'react'
import type { BrotoPetElement } from '../../broto.d'
import { type Chave, useT } from '../../comum/i18n'
import { Broto } from '../../primitivas/Broto'
import { Botao } from '../../primitivas/base'
import { Linha } from '../../primitivas/Linha'
import { NOME_COR_BROTO } from '../../primitivas/nomeDaCor'
import { Salvar, useSalva } from './comum'

const GESTOS: { id: string; texto: Chave }[] = [
  { id: 'pulinho', texto: 'agent.appearance.gesture.hop' },
  { id: 'ri', texto: 'agent.appearance.gesture.laugh' },
  { id: 'comemora', texto: 'agent.appearance.gesture.celebrate' },
]

function gestoAleatorio(): string | undefined {
  const lista = (customElements.get('broto-pet') as { reacoes?: { id: string }[] } | undefined)?.reacoes
  return lista?.length ? lista[Math.floor(Math.random() * lista.length)]?.id : undefined
}

export function Aparencia({ agente }: { agente: Ag }) {
  const { t } = useT()
  const { salva, estado } = useSalva(agente)
  const el = useRef<BrotoPetElement | null>(null)
  const aoMontar = useCallback((e: BrotoPetElement | null) => {
    el.current = e
  }, [])
  return (
    <div>
      <section className="cartao">
        <h2>{t('agent.appearance.title', { name: agente.nome })}</h2>
        <p className="discreto pequeno">{t('agent.appearance.hint')}</p>
        <div className="previa-broto">
          <div className="previa-broto-palco">
            <Broto
              cor={agente.cor}
              expressao={agente.expressao}
              agenteId={agente.id}
              tamanho={96}
              seguir
              interativo
              aoMontar={aoMontar}
            />
          </div>
          <div className="previa-broto-acoes">
            {GESTOS.map((g) => (
              <Botao key={g.id} pequeno type="button" onClick={() => el.current?.reage?.(g.id)}>
                {t(g.texto)}
              </Botao>
            ))}
            <Botao
              pequeno
              type="button"
              onClick={() => {
                const g = gestoAleatorio()
                if (g) el.current?.reage?.(g)
              }}
            >
              {t('agent.appearance.gesture.another')}
            </Botao>
          </div>
        </div>
        <div className="lista-ajustes">
          <Linha titulo={t('agent.appearance.hat')} texto={t('agent.appearance.hatHint')}>
            <fieldset className="escolha-broto" aria-label={t('agent.appearance.hat')}>
              {CHAPEUS_BROTO.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={agente.chapeu === c}
                  className={`escolha-broto-item ${agente.chapeu === c ? 'sel' : ''}`}
                  onClick={() => salva({ chapeu: c })}
                >
                  <span>{NOME_CHAPEU[c]}</span>
                </button>
              ))}
            </fieldset>
          </Linha>
          <Linha titulo={t('agent.appearance.color')}>
            <fieldset className="escolha-broto" aria-label={t('agent.appearance.color')}>
              {CORES_BROTO.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={agente.cor === c}
                  className={`escolha-broto-item ${agente.cor === c ? 'sel' : ''}`}
                  onClick={() => salva({ cor: c })}
                >
                  <span
                    className="escolha-broto-cor"
                    style={{ background: corBroto[c as keyof typeof corBroto] }}
                    aria-hidden="true"
                  />
                  <span>{t(NOME_COR_BROTO[c])}</span>
                </button>
              ))}
            </fieldset>
          </Linha>
        </div>
        <div className="linha">
          <Salvar {...estado} />
        </div>
      </section>
    </div>
  )
}
