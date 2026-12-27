import { HOLD_MIN_MS, screenLocale, translate } from '@broto/types'
import { type KeyboardEvent, useId, useRef, useState } from 'react'
import { useWait } from '../hooks/wait'
import { useWhenChange } from '../hooks/whenChange'
import { baseHour } from './base'
import { Icon } from './Icon'

export type ApproveState = 'enviando' | 'erro' | 'decidido'

export interface WhoDecided {
  porVoce?: boolean | undefined
  nome?: string | undefined
  resultado?: 'approved' | 'declined' | undefined
  em?: number | undefined
}

export interface HowApproved {
  metodo: 'tap' | 'hold' | 'hold_keyboard'
  segurouMs?: number
}

function gerund(verb: string) {
  const v = verb.trim()
  if (screenLocale() !== 'pt-BR') return `${v.replace(/e$/i, '')}ing`
  const m = /^(.*?)(ar|er|ir)$/i.exec(v)
  if (!m) return v
  const end = m[2]?.toLowerCase()
  return `${m[1]}${end === 'ar' ? 'ando' : end === 'ir' ? 'indo' : 'endo'}`
}

export function decidedText(who?: WhoDecided) {
  const when = who?.em ? translate('ui.approve.at', { time: baseHour(who.em) }) : ''
  if (who?.porVoce) {
    return `${who.resultado === 'declined' ? translate('ui.approve.refusedByYou') : translate('ui.approve.approvedByYou')}${when}`
  }
  if (who?.nome) return `${translate('ui.approve.decidedBy', { name: who.nome })}${when}`
  return `${translate('ui.approve.decided')}${when}`
}

export function ApproveButton({
  irreversible,
  onApprove,
  disabled,
  small,
  state,
  decidiu,
  type = 'principal',
  className = '',
  children,
  shortcut,
}: {
  irreversible?: boolean | undefined
  onApprove: (how: HowApproved) => void
  disabled?: boolean | undefined
  small?: boolean | undefined
  state?: ApproveState | undefined
  decidiu?: WhoDecided | undefined
  type?: 'principal' | 'claro'
  className?: string
  children?: string
  shortcut?: string | undefined
}) {
  const baseLabel = children ?? translate('ui.approve.label')
  const idHelp = useId()
  const idError = useId()
  const [holding, setHolding] = useState(false)
  const [hint, setHint] = useState(false)
  const [missed, setMissed] = useState(state === 'erro')
  const inicio = useRef(0)
  const origin = useRef<'hold' | 'hold_keyboard'>('hold')
  const approve = useRef(onApprove)
  approve.current = onApprove
  const sending = state === 'enviando'
  const decided = state === 'decidido'
  const busy = sending || decided

  const stopped = busy || Boolean(disabled)
  const wait = useWait(stopped)
  const target = () => {
    wait.para()
    setHolding(false)
  }
  useWhenChange([stopped], () => {
    if (stopped) setHolding(false)
  })
  useWhenChange([state], () => setMissed(state === 'erro'))

  const comeca = (how: 'hold' | 'hold_keyboard') => {
    if (wait.andando() || disabled || busy) return
    origin.current = how
    inicio.current = performance.now()
    setHolding(true)
    setHint(false)
    setMissed(false)
    wait.agenda(() => {
      target()
      approve.current({ metodo: origin.current, segurouMs: Math.round(performance.now() - inicio.current) })
    }, HOLD_MIN_MS)
  }
  const drop = () => {
    if (!wait.andando()) return
    target()
    setHint(true)
  }

  const size = small ? 14 : 16
  const verb = baseLabel.toLowerCase()
  const kind = `botao botao-${type} ${small ? 'botao-p' : ''} ${className}`
  const errorLine = missed ? (
    <span id={idError} className="erro-texto segurar-erro" role="alert">
      {irreversible
        ? translate('ui.approve.failedHold', { verb })
        : translate('ui.approve.failedTap', { verb })}
    </span>
  ) : null

  if (decided) {
    const icon = decidiu?.resultado === 'approved' ? 'ok' : decidiu?.resultado === 'declined' ? 'x' : null
    return (
      <button
        type="button"
        className={`${kind} botao-decidido`}
        aria-disabled="true"
        onClick={(e) => e.preventDefault()}
      >
        {icon ? <Icon name={icon} size={size} /> : null}
        <span role="status">{decidedText(decidiu)}</span>
      </button>
    )
  }

  const labels = (current: string, all: string[]) => (
    <span className="botao-rotulos">
      {all.map((r) => (
        <span key={r} className={r === current ? undefined : 'botao-rotulo-oculto'}>
          {r}
        </span>
      ))}
    </span>
  )
  const sendingLabel = children ? `${gerund(children)}…` : translate('ui.approve.sending')

  if (!irreversible) {
    const button = (
      <button
        type="button"
        className={kind}
        disabled={disabled}
        aria-disabled={sending || undefined}
        aria-busy={sending || undefined}
        aria-describedby={errorLine ? idError : undefined}
        onClick={() => {
          if (sending) return
          setMissed(false)
          onApprove({ metodo: 'tap' })
        }}
      >
        {shortcut ? (
          <span className="tecla" aria-hidden="true">
            {shortcut}
          </span>
        ) : (
          <Icon name="ok" size={size} />
        )}
        {labels(sending ? sendingLabel : baseLabel, [baseLabel, sendingLabel])}
      </button>
    )
    if (!errorLine) return button
    return (
      <span className="segurar-bloco">
        {button}
        {errorLine}
      </span>
    )
  }
  const keyboard = (e: KeyboardEvent, descending: boolean) => {
    if (e.key !== ' ' && e.key !== 'Enter') return
    e.preventDefault()
    if (descending) {
      if (!e.repeat) comeca('hold_keyboard')
    } else drop()
  }
  const normalLabel = translate('ui.approve.holdTo', { verb })
  return (
    <span className="segurar-bloco">
      <button
        type="button"
        className={`${kind} botao-segurar ${holding ? 'segurando' : ''} ${sending ? 'enviando' : ''}`}
        disabled={disabled}
        aria-disabled={sending || undefined}
        aria-busy={sending || undefined}
        aria-describedby={errorLine ? `${idHelp} ${idError}` : idHelp}
        onPointerDown={(e) => {
          if (e.button === 0) comeca('hold')
        }}
        onPointerUp={drop}
        onPointerLeave={drop}
        onPointerCancel={drop}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => keyboard(e, true)}
        onKeyUp={(e) => keyboard(e, false)}
        onBlur={drop}
        onClick={(e) => e.preventDefault()}
      >
        <span className="segurar-barra" aria-hidden="true" />
        <Icon name="ok" size={size} />
        {labels(sending ? sendingLabel : holding ? translate('ui.approve.holding') : normalLabel, [
          normalLabel,
          translate('ui.approve.holding'),
          sendingLabel,
        ])}
      </button>
      <span
        id={idHelp}
        className={hint && !sending && !missed ? 'segurar-dica pequeno' : 'so-leitor'}
        role="status"
      >
        {translate('ui.approve.irreversible')}
      </span>
      {errorLine}
    </span>
  )
}
