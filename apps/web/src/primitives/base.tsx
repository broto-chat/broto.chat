import type { AgentState } from '@broto/types'
import { screenLocale, translate } from '@broto/types'
import { type ButtonHTMLAttributes, type CSSProperties, type ReactNode, useId } from 'react'
import { flushSync } from 'react-dom'
import { Broto } from './Broto'
import { Icon } from './Icon'

type Type = 'principal' | 'secundario' | 'fantasma' | 'perigo'

export function Button({
  tipo = 'secundario',
  icone,
  pequeno,
  children,
  className = '',
  ...resto
}: ButtonHTMLAttributes<HTMLButtonElement> & { tipo?: Type; icone?: string; pequeno?: boolean }) {
  return (
    <button
      type="button"
      className={`botao botao-${tipo} ${pequeno ? 'botao-p' : ''} ${className}`}
      {...resto}
    >
      {icone && <Icon name={icone} size={pequeno ? 14 : 16} />}
      {children}
    </button>
  )
}

export function IconButton({
  icone,
  rotulo,
  ativo,
  ...resto
}: ButtonHTMLAttributes<HTMLButtonElement> & { icone: string; rotulo: string; ativo?: boolean }) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      title={rotulo}
      className={`botao-icone ${ativo ? 'ativo' : ''}`}
      {...resto}
    >
      <Icon name={icone} size={17} />
    </button>
  )
}

export type Role = 'atencao' | 'ao-vivo' | 'pronto' | 'risco' | 'erro' | 'ia' | 'agendado' | 'neutro'

export function Label({ kind, icon, children }: { kind: Role; icon?: string; children: ReactNode }) {
  return (
    <span className={`etiqueta papel-${kind}`}>
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  )
}

export const INFO_STATE: Record<AgentState, { papel: Role; texto: string }> = {
  idle: {
    papel: 'neutro',
    get texto() {
      return translate('ui.agentState.idle')
    },
  },
  thinking: {
    papel: 'ao-vivo',
    get texto() {
      return translate('ui.agentState.thinking')
    },
  },
  working: {
    papel: 'ao-vivo',
    get texto() {
      return translate('ui.agentState.working')
    },
  },
  waiting: {
    papel: 'atencao',
    get texto() {
      return translate('ui.agentState.waiting')
    },
  },
  replied: {
    papel: 'pronto',
    get texto() {
      return translate('ui.agentState.answered')
    },
  },
  failed: {
    papel: 'erro',
    get texto() {
      return translate('ui.agentState.failed')
    },
  },
  sleeping: {
    papel: 'neutro',
    get texto() {
      return translate('ui.agentState.sleeping')
    },
  },
}

export function Empty({
  title,
  text,
  children,
  state = 'sleeping',
}: {
  title: string
  text: string
  children?: ReactNode
  state?: AgentState
}) {
  return (
    <div className="vazio">
      <Broto color="ouro" state={state === 'sleeping' ? 'sleeping' : 'idle'} size={132} follow interactive />
      <h2>{title}</h2>
      <p>{text}</p>
      {children && <div className="linha">{children}</div>}
    </div>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="campo">
      <span className="campo-rotulo">{label}</span>
      {children}
      {hint && <span className="campo-dica">{hint}</span>}
    </label>
  )
}

export function swapWithTransition(f: () => void) {
  const doc = document as Document & { startViewTransition?: (callback: () => void) => unknown }
  if (!doc.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return f()
  doc.startViewTransition(() => flushSync(f))
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  disabled,
}: {
  value: T
  options: { valor: T; texto: string }[]
  onChange: (v: T) => void
  label: string
  disabled?: boolean
}) {
  const name = `segmento-${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  return (
    <fieldset aria-label={label} className="segmentado" disabled={disabled}>
      {options.map((o) => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={o.valor === value}
          className={o.valor === value ? 'sel' : ''}
          style={o.valor === value ? ({ viewTransitionName: name } as CSSProperties) : undefined}
          onClick={() => o.valor !== value && swapWithTransition(() => onChange(o.valor))}
        >
          {o.texto}
        </button>
      ))}
    </fieldset>
  )
}

export function Checkbox({
  marked,
  label,
  onChange,
  disabled,
}: {
  marked: boolean
  label: string
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-pressed={marked}
      aria-label={label}
      disabled={disabled}
      className={`caixinha ${marked ? 'marcada' : ''}`}
      onClick={() => onChange(!marked)}
    >
      {marked && <Icon name="ok" size={12} />}
    </button>
  )
}

export function Interruptor({
  enabled,
  onChange,
  label,
  disabled,
}: {
  enabled: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={enabled}
      aria-label={label}
      className={`interruptor ${enabled ? 'ligado' : ''}`}
      onClick={() => onChange(!enabled)}
    >
      <span />
    </button>
  )
}

export function when(t: number) {
  const rtf = new Intl.RelativeTimeFormat(screenLocale(), { numeric: 'auto' })
  const d = (t - Date.now()) / 1000
  const abs = Math.abs(d)
  if (abs < 45) return d < 0 ? translate('ui.time.now') : translate('ui.time.soon')
  if (abs < 3600) return rtf.format(Math.round(d / 60), 'minute')
  if (abs < 86400) return rtf.format(Math.round(d / 3600), 'hour')
  return rtf.format(Math.round(d / 86400), 'day')
}
export function baseHour(t: number) {
  return new Date(t).toLocaleTimeString(screenLocale(), { hour: '2-digit', minute: '2-digit' })
}
export function messageHour(t: number) {
  const d = new Date(t)
  const today = new Date().setHours(0, 0, 0, 0)
  if (t >= today) return baseHour(t)
  if (t >= today - 86_400_000) return translate('ui.time.yesterdayAt', { time: baseHour(t) })
  return `${d.toLocaleDateString(screenLocale(), { day: 'numeric', month: 'short' }).replace('.', '')}, ${baseHour(t)}`
}
export function duration(since: number) {
  const s = Math.max(0, Math.round((Date.now() - since) / 1000))
  if (s < 60) return `${s} s`
  if (s < 3600) return `${Math.round(s / 60)} min`
  return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`
}
export function initial(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
}
