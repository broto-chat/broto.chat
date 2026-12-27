import { brotoColor } from '@broto/tokens'
import { type Agent as Ag, BROTO_COLORS, BROTO_HATS, type BrotoHat, HAT_NAME } from '@broto/types'
import { useCallback, useRef } from 'react'
import type { BrotoPetElement } from '../../broto.d'
import { type Key, useT } from '../../common/i18n'
import { Broto } from '../../primitives/Broto'
import { Segmented } from '../../primitives/base'
import { Save, useSave } from './common'

const GESTURES: { id: string; texto: Key }[] = [
  { id: 'pulinho', texto: 'agent.appearance.gesture.hop' },
  { id: 'ri', texto: 'agent.appearance.gesture.laugh' },
  { id: 'comemora', texto: 'agent.appearance.gesture.celebrate' },
]

function randomGesture(): string | undefined {
  const list = (customElements.get('broto-pet') as { reacoes?: { id: string }[] } | undefined)?.reacoes
  return list?.length ? list[Math.floor(Math.random() * list.length)]?.id : undefined
}

export function Appearance({ agent, readOnly }: { agent: Ag; readOnly: boolean }) {
  const { t } = useT()
  const { salva, estado } = useSave(agent)
  const el = useRef<BrotoPetElement | null>(null)
  const onMount = useCallback((e: BrotoPetElement | null) => {
    el.current = e
  }, [])
  return (
    <div className="pf-grade">
      <div className="pf-lado estreito previa">
        <div className="pf-palco">
          <Broto
            color={agent.cor}
            expression={agent.expressao}
            agentId={agent.id}
            size={132}
            follow
            interactive
            onMount={onMount}
          />
        </div>
        <p className="pf-fraco">{t('agent.appearance.everywhere')}</p>
        <Save {...estado} />
      </div>
      <div className="pf-principal">
        <section className="pf-cartao">
          <h2>{t('agent.appearance.colorTitle')}</h2>
          <fieldset className="pf-cores" aria-label={t('agent.appearance.color')} disabled={readOnly}>
            {BROTO_COLORS.map((c) => (
              <button key={c} type="button" aria-pressed={agent.cor === c} onClick={() => salva({ cor: c })}>
                <i style={{ background: brotoColor[c as keyof typeof brotoColor] }} aria-hidden="true" />
                <span>{t(`common.color.${c}`)}</span>
              </button>
            ))}
          </fieldset>
        </section>
        <section className="pf-cartao">
          <h2>{t('agent.appearance.hat')}</h2>
          <div>
            <Segmented
              label={t('agent.appearance.hat')}
              value={agent.chapeu as BrotoHat}
              options={BROTO_HATS.map((c) => ({ valor: c, texto: HAT_NAME[c] }))}
              onChange={(c) => salva({ chapeu: c })}
              disabled={readOnly}
            />
          </div>
        </section>
        <section className="pf-cartao">
          <div className="pf-titulo">
            <h2>{t('agent.appearance.gestures')}</h2>
            <span className="pf-fraco">{t('agent.appearance.gesturesHint', { name: agent.nome })}</span>
          </div>
          <div className="pf-botoes">
            {GESTURES.map((g) => (
              <button key={g.id} type="button" className="tm-btn" onClick={() => el.current?.reage?.(g.id)}>
                {t(g.texto)}
              </button>
            ))}
            <button
              type="button"
              className="tm-btn"
              onClick={() => {
                const g = randomGesture()
                if (g) el.current?.reage?.(g)
              }}
            >
              {t('agent.appearance.gesture.another')}
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}
