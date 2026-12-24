import { screenLocale, translate } from '@broto/types'
import { type KeyboardEvent, type ReactNode, useCallback, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useBubblePosition } from '../ganchos/bubble'
import { useFocus, useScrollUntil } from '../ganchos/dom'
import { useEvent } from '../ganchos/event'
import { useWhenChange } from '../ganchos/whenChange'
import { Icon } from './Icon'

export function useBubble(open: boolean, close: () => void, ancora: React.RefObject<HTMLElement | null>) {
  const bubble = useRef<HTMLDivElement>(null)
  const pos = useBubblePosition(open, ancora, bubble)

  useEvent(
    'documento',
    'pointerdown',
    (e) => {
      const t = e.target as Node
      if (bubble.current?.contains(t) || ancora.current?.contains(t)) return
      close()
    },
    { captura: true, ligado: open },
  )
  useEvent(
    'documento',
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !bubble.current?.contains(document.activeElement)) return
      e.stopPropagation()
      close()
      ancora.current?.focus()
    },
    { ligado: open },
  )

  return { balao: bubble, pos }
}

export function Bubble({
  aberto,
  pos,
  balao,
  children,
  className = '',
  rotulo,
  id,
  papel = 'dialog',
}: {
  aberto: boolean
  pos: ReturnType<typeof useBubble>['pos']
  balao: React.RefObject<HTMLDivElement | null>
  children: ReactNode
  className?: string
  rotulo: string
  id?: string
  papel?: 'dialog' | 'listbox'
}) {
  if (!aberto || typeof document === 'undefined') return null
  const props = {
    ref: balao,
    id,
    'aria-label': rotulo,
    className: `balao ${pos?.acima ? 'acima' : ''} ${className}`,
    style: pos
      ? { top: pos.top, left: pos.left, minWidth: pos.minWidth }
      : { top: -9999, left: -9999, visibility: 'hidden' as const },
  }
  return createPortal(
    papel === 'listbox' ? (
      <div role="listbox" {...props}>
        {children}
      </div>
    ) : (
      <div role="dialog" {...props}>
        {children}
      </div>
    ),
    document.body,
  )
}

export interface Option<T extends string = string> {
  valor: T
  rotulo: string
  sub?: string
  marca?: ReactNode
  grupo?: string
  desativada?: boolean
}

export function Choice<T extends string>({
  valor,
  opcoes,
  muda,
  rotulo,
  vazio = 'Escolha',
  tamanho = 'm',
  variante = 'campo',
  cheia = false,
  desativado = false,
  className = '',
}: {
  valor: T
  opcoes: Option<T>[]
  muda: (v: T) => void
  rotulo: string
  vazio?: string
  tamanho?: 'p' | 'm'
  variante?: 'campo' | 'fantasma'
  cheia?: boolean
  desativado?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const button = useRef<HTMLButtonElement>(null)
  const id = useId()
  const close = useCallback(() => setOpen(false), [])
  const { balao, pos } = useBubble(open, close, button)
  const current = opcoes.find((o) => o.valor === valor)
  const search = useRef({ texto: '', ate: 0 })

  const doOpen = () => {
    if (desativado) return
    setActive(
      Math.max(
        0,
        opcoes.findIndex((o) => o.valor === valor),
      ),
    )
    setOpen(true)
  }
  const choose = (o: Option<T>) => {
    if (o.desativada) return
    muda(o.valor)
    setOpen(false)
    button.current?.focus()
  }
  const anda = (from: number, step: number) => {
    for (let i = 1; i <= opcoes.length; i++) {
      const j = (from + step * i + opcoes.length) % opcoes.length
      if (!opcoes[j]?.desativada) return j
    }
    return from
  }

  useScrollUntil(() => (open ? balao.current?.querySelector(`[data-i="${active}"]`) : null), [active, open], {
    block: 'nearest',
  })

  const keys = (e: KeyboardEvent) => {
    if (desativado) return
    const k = e.key
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(k)) {
        e.preventDefault()
        doOpen()
      }
      return
    }
    if (k === 'Escape' || k === 'Tab') {
      if (k === 'Escape') e.preventDefault()
      setOpen(false)
    } else if (k === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => anda(i, 1))
    } else if (k === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => anda(i, -1))
    } else if (k === 'Home' || k === 'End') {
      e.preventDefault()
      setActive(k === 'Home' ? anda(-1, 1) : anda(opcoes.length, -1))
    } else if (k === 'Enter' || k === ' ') {
      e.preventDefault()
      const o = opcoes[active]
      if (o) choose(o)
    } else if (k.length === 1) {
      const now = Date.now()
      search.current = {
        texto: (now < search.current.ate ? search.current.texto : '') + k.toLowerCase(),
        ate: now + 700,
      }
      const i = opcoes.findIndex(
        (o) => !o.desativada && o.rotulo.toLowerCase().startsWith(search.current.texto),
      )
      if (i >= 0) setActive(i)
    }
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        role="combobox"
        className={`escolha escolha-${variante} escolha-${tamanho} ${cheia ? 'cheia' : ''} ${open ? 'aberta' : ''} ${className}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${rotulo}: ${current?.rotulo ?? vazio}`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        disabled={desativado}
        onClick={() => (open ? setOpen(false) : doOpen())}
        onKeyDown={keys}
      >
        {current?.marca && <span className="escolha-marca">{current.marca}</span>}
        <span className={`escolha-texto ${current ? '' : 'sem-valor'}`}>{current?.rotulo ?? vazio}</span>
        <Icon nome="baixo" tamanho={14} className="escolha-seta" />
      </button>
      <Bubble
        aberto={open}
        pos={pos}
        balao={balao}
        rotulo={rotulo}
        id={id}
        papel="listbox"
        className="balao-lista"
      >
        {opcoes.map((o, i) => {
          const group = o.grupo && o.grupo !== opcoes[i - 1]?.grupo ? o.grupo : null
          return (
            <div key={`${o.grupo ?? ''}${o.valor}`} role="presentation">
              {group && (
                <p className="balao-grupo" role="presentation">
                  {group}
                </p>
              )}
              {/* biome-ignore lint/a11y/useFocusableInteractive: focus stays on the button; the active one comes through aria-activedescendant */}
              <div
                id={`${id}-${i}`}
                data-i={i}
                role="option"
                aria-selected={o.valor === valor}
                aria-disabled={o.desativada || undefined}
                className={`balao-opcao ${i === active ? 'ativa' : ''} ${o.valor === valor ? 'sel' : ''} ${o.desativada ? 'desativada' : ''}`}
                onPointerEnter={() => !o.desativada && setActive(i)}
                onClick={() => choose(o)}
                onKeyDown={() => {}}
              >
                {o.marca && <span className="escolha-marca">{o.marca}</span>}
                <span className="balao-opcao-textos">
                  <span>{o.rotulo}</span>
                  {o.sub && <span className="balao-opcao-sub">{o.sub}</span>}
                </span>
                {o.valor === valor && <Icon nome="ok" tamanho={14} className="balao-opcao-ok" />}
              </div>
            </div>
          )
        })}
      </Bubble>
    </>
  )
}

const twoDig = (n: number) => String(n).padStart(2, '0')
export const isoDay = (d: Date) => `${d.getFullYear()}-${twoDig(d.getMonth() + 1)}-${twoDig(d.getDate())}`
const ofIso = (s: string) => {
  const [a, m, d] = s.split('-').map(Number)
  return a && m && d ? new Date(a, m - 1, d) : null
}
const week = () =>
  Array.from({ length: 7 }, (_, i) =>
    new Date(2024, 0, 7 + i).toLocaleDateString(screenLocale(), { weekday: 'narrow' }),
  )

export function DateChoice({
  valor,
  muda,
  rotulo,
  vazio = 'Sem data',
  limpar = true,
  tamanho = 'm',
  desativado = false,
}: {
  valor: string
  muda: (v: string) => void
  rotulo: string
  vazio?: string
  limpar?: boolean
  tamanho?: 'p' | 'm'
  desativado?: boolean
}) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  const { balao, pos } = useBubble(open, close, button)
  const chosen = ofIso(valor)
  const [month, setMonth] = useState(() => {
    const d = chosen ?? new Date()
    return new Date(d.getFullYear(), d.getMonth(), 1)
  })
  const [foco, setFocus] = useState<string>(valor || isoDay(new Date()))
  const today = isoDay(new Date())

  const days = useMemo(() => {
    const start = new Date(month)
    start.setDate(1 - start.getDay())
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start)
      d.setDate(start.getDate() + i)
      return d
    })
  }, [month])

  const doOpen = () => {
    if (desativado) return
    const d = chosen ?? new Date()
    setMonth(new Date(d.getFullYear(), d.getMonth(), 1))
    setFocus(isoDay(d))
    setOpen(true)
  }
  useWhenChange([foco, open], () => {
    const d = open ? ofIso(foco) : null
    if (d && (d.getMonth() !== month.getMonth() || d.getFullYear() !== month.getFullYear()))
      setMonth(new Date(d.getFullYear(), d.getMonth(), 1))
  })
  useFocus(
    () => (open ? balao.current?.querySelector<HTMLButtonElement>(`[data-dia="${foco}"]`) : null),
    [foco, open],
  )

  const choose = (s: string) => {
    muda(s)
    setOpen(false)
    button.current?.focus()
  }
  const move = (days: number) => {
    const d = ofIso(foco) ?? new Date()
    d.setDate(d.getDate() + days)
    setFocus(isoDay(d))
  }
  const keys = (e: KeyboardEvent) => {
    const map: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }
    if (e.key in map) {
      e.preventDefault()
      move(map[e.key] ?? 0)
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault()
      const d = ofIso(foco) ?? new Date()
      d.setMonth(d.getMonth() + (e.key === 'PageUp' ? -1 : 1))
      setFocus(isoDay(d))
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
      button.current?.focus()
    }
  }
  const text = chosen
    ? chosen
        .toLocaleDateString(screenLocale(), {
          day: 'numeric',
          month: 'short',
          ...(chosen.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
        })
        .replace(/\./g, '')
        .replace(/ de /g, ' ')
    : vazio

  return (
    <>
      <button
        ref={button}
        type="button"
        className={`escolha escolha-campo escolha-${tamanho} ${open ? 'aberta' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${rotulo}: ${text}`}
        disabled={desativado}
        onClick={() => (open ? setOpen(false) : doOpen())}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            doOpen()
          }
        }}
      >
        <Icon nome="calendario" tamanho={14} className="escolha-icone" />
        <span className={`escolha-texto ${chosen ? '' : 'sem-valor'}`}>{text}</span>
        <Icon nome="baixo" tamanho={14} className="escolha-seta" />
      </button>
      <Bubble aberto={open} pos={pos} balao={balao} rotulo={rotulo} className="balao-calendario">
        <div className="calendario-topo">
          <button
            type="button"
            className="botao-icone"
            aria-label={translate('ui.calendar.previous')}
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          >
            <Icon nome="esquerda" tamanho={15} />
          </button>
          <strong>
            {(() => {
              const title = month.toLocaleDateString(screenLocale(), { month: 'long', year: 'numeric' })
              return title.charAt(0).toUpperCase() + title.slice(1)
            })()}
          </strong>
          <button
            type="button"
            className="botao-icone"
            aria-label={translate('ui.calendar.next')}
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          >
            <Icon nome="direita" tamanho={15} />
          </button>
        </div>
        {/* biome-ignore lint/a11y/useSemanticElements: day grid with arrow navigation */}
        <div className="calendario-grade" role="grid" onKeyDown={keys} tabIndex={-1}>
          {week().map((s, i) => (
            <span key={`${s}${i}`} className="calendario-semana" aria-hidden="true">
              {s}
            </span>
          ))}
          {days.map((d) => {
            const s = isoDay(d)
            const outside = d.getMonth() !== month.getMonth()
            return (
              <button
                key={s}
                type="button"
                data-dia={s}
                tabIndex={s === foco ? 0 : -1}
                aria-pressed={s === valor}
                aria-label={d.toLocaleDateString(screenLocale(), {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })}
                className={`calendario-dia ${outside ? 'fora' : ''} ${s === today ? 'hoje' : ''} ${s === valor ? 'sel' : ''}`}
                onClick={() => choose(s)}
              >
                {d.getDate()}
              </button>
            )
          })}
        </div>
        <div className="calendario-rodape">
          <button type="button" className="link-botao pequeno" onClick={() => choose(today)}>
            {translate('ui.calendar.today')}
          </button>
          {limpar && valor && (
            <button type="button" className="link-botao pequeno" onClick={() => choose('')}>
              {translate('ui.calendar.clear')}
            </button>
          )}
        </div>
      </Bubble>
    </>
  )
}

export function HourChoice({
  valor,
  muda,
  rotulo,
  tamanho = 'm',
}: {
  valor: string
  muda: (v: string) => void
  rotulo: string
  tamanho?: 'p' | 'm'
}) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])
  const { balao, pos } = useBubble(open, close, button)
  const [h = 9, m = 0] = valor.split(':').map(Number)
  const minutes = [...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), m])].sort((a, b) => a - b)
  useScrollUntil(
    () => (open && pos ? balao.current?.querySelectorAll('.hora-coluna .sel') : null),
    [open, pos === null],
    { block: 'center' },
  )
  const put = (hh: number, mm: number) => muda(`${twoDig(hh)}:${twoDig(mm)}`)
  const column = (title: string, items: number[], current: number, f: (n: number) => void) => (
    <div className="hora-coluna" role="listbox" aria-label={title}>
      {items.map((n) => (
        <button
          key={n}
          type="button"
          role="option"
          aria-selected={n === current}
          className={n === current ? 'sel' : ''}
          onClick={() => f(n)}
        >
          {twoDig(n)}
        </button>
      ))}
    </div>
  )
  return (
    <>
      <button
        ref={button}
        type="button"
        className={`escolha escolha-campo escolha-${tamanho} escolha-hora ${open ? 'aberta' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${rotulo}: ${valor}`}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            const total = (h * 60 + m + (e.key === 'ArrowUp' ? 5 : -5) + 1440) % 1440
            put(Math.floor(total / 60), total % 60)
          } else if (e.key === 'Escape') setOpen(false)
        }}
      >
        <Icon nome="relogio" tamanho={14} className="escolha-icone" />
        <span className="escolha-texto">{valor}</span>
      </button>
      <Bubble aberto={open} pos={pos} balao={balao} rotulo={rotulo} className="balao-hora">
        {column(
          'Horas',
          Array.from({ length: 24 }, (_, i) => i),
          h,
          (x) => put(x, m),
        )}
        {column('Minutos', minutes, m, (x) => {
          put(h, x)
          setOpen(false)
          button.current?.focus()
        })}
      </Bubble>
    </>
  )
}

export function Numero({
  valor,
  muda,
  rotulo,
  min = 0,
  max = 999,
  passo = 1,
}: {
  valor: number
  muda: (v: number) => void
  rotulo: string
  min?: number
  max?: number
  passo?: number
}) {
  const [text, setText] = useState(String(valor))
  useWhenChange([valor], () => setText(String(valor)))
  const put = (n: number) => muda(Math.max(min, Math.min(max, n)))
  return (
    // biome-ignore lint/a11y/useSemanticElements: composite control (− field +)
    <span className="numero" role="group" aria-label={rotulo}>
      <button
        type="button"
        aria-label={translate('ui.number.less')}
        disabled={valor <= min}
        onClick={() => put(valor - passo)}
      >
        <Icon nome="menos" tamanho={14} />
      </button>
      <input
        inputMode="numeric"
        value={text}
        aria-label={rotulo}
        onChange={(e) => setText(e.target.value.replace(/\D/g, ''))}
        onBlur={() => put(Number(text) || min)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault()
            put(valor + (e.key === 'ArrowUp' ? passo : -passo))
          } else if (e.key === 'Enter') put(Number(text) || min)
        }}
      />
      <button
        type="button"
        aria-label={translate('ui.number.more')}
        disabled={valor >= max}
        onClick={() => put(valor + passo)}
      >
        <Icon nome="mais" tamanho={14} />
      </button>
    </span>
  )
}
