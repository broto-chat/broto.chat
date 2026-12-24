import { translate } from '@broto/types'
import { type ReactNode, useCallback, useRef, useState } from 'react'
import { Bubble, useBubble } from './Choice'
import { Icon, type IconName } from './Icon'

export function menuIndex(key: string, current: number, total: number): number | null {
  if (total <= 0) return null
  if (key === 'Home') return 0
  if (key === 'End') return total - 1
  if (key === 'ArrowDown') return (current + 1) % total
  if (key === 'ArrowUp') return (current - 1 + total) % total
  return null
}

const KEYS: Record<string, string> = { '⌘': 'Meta', '⇧': 'Shift', '⌥': 'Alt', '⌃': 'Control' }
const PC_KEYS: Record<string, string> = { '⌘': 'Control', '⇧': 'Shift', '⌥': 'Alt', '⌃': 'Control' }
const PC_NAMES: Record<string, string> = { '⌘': 'Ctrl', '⇧': 'Shift', '⌥': 'Alt', '⌃': 'Ctrl' }
const MAC_ORDER = ['⌃', '⌥', '⇧', '⌘']
const PC_ORDER = ['⌘', '⌃', '⌥', '⇧']

export function isMac(): boolean {
  if (typeof navigator === 'undefined') return true
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } }
  return /mac/i.test(nav.userAgentData?.platform || nav.platform || nav.userAgent || '')
}

function keys(shortcut: string, order: string[]): string[] {
  const t = [...shortcut.replace(/\s+/g, '')]
  const mods = order.filter((m) => t.includes(m))
  const rest = t.filter((c) => !(c in KEYS)).map((c) => c.toUpperCase())
  return [...new Set(mods), ...rest]
}

export function shortcutLabel(shortcut: string, mac = isMac()): string {
  if (mac) return keys(shortcut, MAC_ORDER).join('')
  const names = keys(shortcut, PC_ORDER).map((c) => PC_NAMES[c] ?? c)
  return [...new Set(names)].join('+')
}

export function ariaShortcut(shortcut: string, mac = isMac()): string {
  if (mac)
    return keys(shortcut, MAC_ORDER)
      .map((c) => KEYS[c] ?? c)
      .join('+')
  const names = keys(shortcut, PC_ORDER).map((c) => PC_KEYS[c] ?? c)
  return [...new Set(names)].join('+')
}

export interface MenuItem {
  rotulo: string
  icone?: IconName
  perigo?: boolean
  desativado?: boolean
  separa?: boolean
  atalho?: string
  faz: () => void
}

export function Menu({
  itens,
  rotulo,
  icone = 'pontos',
  gatilho,
  className = '',
  classeBase,
  aberto: openOutside,
  aoMudar,
}: {
  itens: MenuItem[]
  rotulo: string
  icone?: IconName
  gatilho?: ReactNode
  className?: string
  classeBase?: string
  aberto?: boolean
  aoMudar?: (open: boolean) => void
}) {
  const [openInside, setOpenInside] = useState(false)
  const open = openOutside ?? openInside
  const setOpen = (v: boolean | ((x: boolean) => boolean)) => {
    const fresh = typeof v === 'function' ? v(open) : v
    setOpenInside(fresh)
    aoMudar?.(fresh)
  }
  const button = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => {
    setOpenInside(false)
    aoMudar?.(false)
  }, [aoMudar])
  const { balao, pos } = useBubble(open, close, button)
  const valid = itens.filter((i) => !i.desativado)
  if (!itens.length) return null
  const foca = (key: string) => {
    const bts = [...(balao.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
    const i = bts.indexOf(document.activeElement as HTMLButtonElement)
    const target = menuIndex(key, i, bts.length)
    if (target !== null) bts[target]?.focus()
  }
  return (
    <>
      <button
        ref={button}
        type="button"
        className={`${classeBase ?? (gatilho ? 'botao botao-fantasma botao-p' : 'botao-icone')} ${className}`}
        aria-label={rotulo}
        aria-haspopup="menu"
        aria-expanded={open}
        data-dica={gatilho ? undefined : rotulo}
        onClick={(e) => {
          e.stopPropagation()
          setOpen((v) => !v)
          requestAnimationFrame(() =>
            balao.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus(),
          )
        }}
      >
        {gatilho ?? <Icon nome={icone} tamanho={16} />}
      </button>
      <Bubble aberto={open} pos={pos} balao={balao} rotulo={rotulo} className="balao-menu">
        <div
          role="menu"
          tabIndex={-1}
          onKeyDown={(e) => {
            if (e.key === 'Tab') {
              close()
              button.current?.focus()
              return
            }
            if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) foca(e.key)
            else if (e.key === 'Escape') {
              close()
              button.current?.focus()
            } else return
            e.preventDefault()
          }}
        >
          {itens.map((i) => (
            <div key={i.rotulo}>
              {i.separa && <hr className="menu-separa" />}
              <button
                type="button"
                role="menuitem"
                aria-keyshortcuts={i.atalho ? ariaShortcut(i.atalho) : undefined}
                className={`menu-item ${i.perigo ? 'perigo' : ''}`}
                disabled={i.desativado}
                onClick={(e) => {
                  e.stopPropagation()
                  close()
                  i.faz()
                }}
              >
                {i.icone && <Icon nome={i.icone} tamanho={15} />}
                {i.rotulo}
                {i.atalho && <kbd className="menu-kbd">{shortcutLabel(i.atalho)}</kbd>}
              </button>
            </div>
          ))}
          {!valid.length && <p className="discreto pequeno menu-vazio">{translate('ui.menu.empty')}</p>}
        </div>
      </Bubble>
    </>
  )
}
