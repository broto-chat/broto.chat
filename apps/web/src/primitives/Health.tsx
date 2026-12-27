import { translate, translatePlural } from '@broto/types'
import type { ReactNode } from 'react'
import { Button } from './base'
import { Icon } from './Icon'

export type HealthState = 'ok' | 'atencao' | 'problema'

export const HEALTH_STATE: Record<HealthState, { texto: string; icone: string }> = {
  ok: {
    get texto() {
      return translate('ui.health.ok')
    },
    icone: 'ok',
  },
  atencao: {
    get texto() {
      return translate('ui.health.attention')
    },
    icone: 'aviso',
  },
  problema: {
    get texto() {
      return translate('ui.health.problem')
    },
    icone: 'x',
  },
}

export type HealthAction = {
  rotulo: string
  aoClicar: () => void
  ocupado?: boolean
}

export function HealthLine({
  title,
  detail: detalhe,
  state,
  usage,
  action: acao,
}: {
  title: string
  detail?: ReactNode
  state: HealthState
  usage?: number | undefined
  action?: HealthAction | undefined
}) {
  const info = HEALTH_STATE[state]
  return (
    <li className={`saude-linha saude-${state}`}>
      <span className="saude-estado" role="img" aria-label={info.texto}>
        <Icon name={info.icone} size={14} />
      </span>
      <span className="saude-texto">
        <span className="saude-titulo">{title}</span>
        {detalhe && <span className="saude-detalhe">{detalhe}</span>}
      </span>
      {usage !== undefined && (
        <span className="saude-uso" aria-hidden="true">
          <span style={{ width: `${Math.max(0, Math.min(1, usage)) * 100}%` }} />
        </span>
      )}
      {acao && (
        <Button pequeno disabled={acao.ocupado} aria-busy={acao.ocupado || undefined} onClick={acao.aoClicar}>
          {acao.rotulo}
        </Button>
      )}
    </li>
  )
}

export function stateWorse(states: HealthState[]): HealthState {
  if (states.includes('problema')) return 'problema'
  if (states.includes('atencao')) return 'atencao'
  return 'ok'
}

export function HealthCard({
  title,
  states,
  children,
}: {
  title: string
  states: HealthState[]
  children: ReactNode
}) {
  const worse = stateWorse(states)
  const problems = states.filter((e) => e !== 'ok').length
  const summary = problems === 0 ? HEALTH_STATE.ok.texto : translatePlural('ui.health.points', problems)
  return (
    <section className={`saude-cartao saude-${worse}`} aria-label={title}>
      <header className="saude-cabeca">
        <h3 className="saude-cartao-titulo">{title}</h3>
        <span
          className={`etiqueta papel-${worse === 'ok' ? 'pronto' : worse === 'atencao' ? 'risco' : 'erro'}`}
        >
          <Icon name={HEALTH_STATE[worse].icone} size={12} />
          {summary}
        </span>
      </header>
      <ul className="saude-lista">{children}</ul>
    </section>
  )
}
