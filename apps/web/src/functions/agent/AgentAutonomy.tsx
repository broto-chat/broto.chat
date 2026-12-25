import { type Agent as Ag, MODES, modeOf, modeOrder } from '@broto/types'
import { useState } from 'react'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { inheritance, Temporary } from '../../primitives/Autonomy'
import { Icon } from '../../primitives/Icon'
import { Save, useSave } from './common'

export function AgentAutonomy({ agente, readOnly }: { agente: Ag; readOnly: boolean }) {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const { salva, estado } = useSave(agente)
  const [liberando, setLiberando] = useState(false)
  if (!panel) return null
  const ws = panel.workspace
  const department = panel.setores.find((s) => s.id === agente.setorId) ?? null
  const up = inheritance(ws.ajustes.autonomia, department)
  const can = !readOnly && panel.permissoes.includes('autonomia.gerenciar')
  const pol = agente.autonomia
  const ceiling = ws.ajustes.autonomia.teto
  const change = (p: typeof pol) => salva({ autonomia: p })
  const valid = modeOf(pol) ?? up.modo
  const current = MODES.find((m) => m.id === valid)
  const temporary = Boolean(pol.temporario && pol.temporario.ate > Date.now())
  return (
    <section className="pf-secao">
      <div className="pf-titulo">
        <h2>{t('agent.autonomy.title')}</h2>
        <Save {...estado} />
      </div>
      <div className="pf-cartao autonomia">
        <div className="pf-autonomia-linha">
          <fieldset className="segmentado" aria-label={t('agent.autonomy.title')} disabled={!can}>
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={valid === m.id}
                className={valid === m.id ? 'sel' : ''}
                disabled={modeOrder(m.id) > modeOrder(ceiling)}
                title={m.descricao}
                onClick={() => change({ ...pol, modo: m.id })}
              >
                {m.nome}
              </button>
            ))}
          </fieldset>
          <span className="tm-folga" />
          {!temporary && !readOnly && (
            <button
              type="button"
              className="tm-btn"
              disabled={!can}
              aria-expanded={liberando}
              onClick={() => setLiberando((v) => !v)}
            >
              <Icon nome="relogio" tamanho={15} />
              {t('agent.autonomy.forAWhile')}
            </button>
          )}
        </div>
        <p className="pf-suave">
          {current ? current.curto.charAt(0).toUpperCase() + current.curto.slice(1) : ''}.{' '}
          {pol.modo === null || readOnly ? (
            pol.modo === null && t('agent.autonomy.inherited', { from: up.de })
          ) : (
            <button
              type="button"
              className="tm-link sublinhado"
              onClick={() => change({ ...pol, modo: null })}
            >
              {t('agent.autonomy.useInherited')}
            </button>
          )}
          {!can && !readOnly && ` ${t('agent.autonomy.cannot')}`}
        </p>
        {(temporary || liberando) && (
          <Temporary politica={pol} teto={ceiling} desativado={!can} somenteLer={readOnly} muda={change} />
        )}
      </div>
    </section>
  )
}
