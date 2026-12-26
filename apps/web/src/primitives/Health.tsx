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
  titulo,
  detalhe,
  estado,
  uso,
  acao,
}: {
  titulo: string
  detalhe?: ReactNode
  estado: HealthState
  uso?: number | undefined
  acao?: HealthAction | undefined
}) {
  const info = HEALTH_STATE[estado]
  return (
    <li className={`saude-linha saude-${estado}`}>
      <span className="saude-estado" role="img" aria-label={info.texto}>
        <Icon nome={info.icone} tamanho={14} />
      </span>
      <span className="saude-texto">
        <span className="saude-titulo">{titulo}</span>
        {detalhe && <span className="saude-detalhe">{detalhe}</span>}
      </span>
      {uso !== undefined && (
        <span className="saude-uso" aria-hidden="true">
          <span style={{ width: `${Math.max(0, Math.min(1, uso)) * 100}%` }} />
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
  titulo,
  estados,
  children,
}: {
  titulo: string
  estados: HealthState[]
  children: ReactNode
}) {
  const worse = stateWorse(estados)
  const problems = estados.filter((e) => e !== 'ok').length
  const summary = problems === 0 ? HEALTH_STATE.ok.texto : translatePlural('ui.health.points', problems)
  return (
    <section className={`saude-cartao saude-${worse}`} aria-label={titulo}>
      <header className="saude-cabeca">
        <h3 className="saude-cartao-titulo">{titulo}</h3>
        <span
          className={`etiqueta papel-${worse === 'ok' ? 'pronto' : worse === 'atencao' ? 'risco' : 'erro'}`}
        >
          <Icon nome={HEALTH_STATE[worse].icone} tamanho={12} />
          {summary}
        </span>
      </header>
      <ul className="saude-lista">{children}</ul>
    </section>
  )
}
