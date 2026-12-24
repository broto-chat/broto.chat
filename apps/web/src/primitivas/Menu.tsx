import { translate } from '@broto/types'
import { type ReactNode, useCallback, useRef, useState } from 'react'
import { Balao, useBalao } from './Escolha'
import { Icone, type NomeIcone } from './Icone'

export function indiceMenu(tecla: string, atual: number, total: number): number | null {
  if (total <= 0) return null
  if (tecla === 'Home') return 0
  if (tecla === 'End') return total - 1
  if (tecla === 'ArrowDown') return (atual + 1) % total
  if (tecla === 'ArrowUp') return (atual - 1 + total) % total
  return null
}

const TECLAS: Record<string, string> = { '⌘': 'Meta', '⇧': 'Shift', '⌥': 'Alt', '⌃': 'Control' }
const TECLAS_PC: Record<string, string> = { '⌘': 'Control', '⇧': 'Shift', '⌥': 'Alt', '⌃': 'Control' }
const NOMES_PC: Record<string, string> = { '⌘': 'Ctrl', '⇧': 'Shift', '⌥': 'Alt', '⌃': 'Ctrl' }
const ORDEM_MAC = ['⌃', '⌥', '⇧', '⌘']
const ORDEM_PC = ['⌘', '⌃', '⌥', '⇧']

export function ehMac(): boolean {
  if (typeof navigator === 'undefined') return true
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } }
  return /mac/i.test(nav.userAgentData?.platform || nav.platform || nav.userAgent || '')
}

function teclas(atalho: string, ordem: string[]): string[] {
  const t = [...atalho.replace(/\s+/g, '')]
  const mods = ordem.filter((m) => t.includes(m))
  const resto = t.filter((c) => !(c in TECLAS)).map((c) => c.toUpperCase())
  return [...new Set(mods), ...resto]
}

export function rotuloAtalho(atalho: string, mac = ehMac()): string {
  if (mac) return teclas(atalho, ORDEM_MAC).join('')
  const nomes = teclas(atalho, ORDEM_PC).map((c) => NOMES_PC[c] ?? c)
  return [...new Set(nomes)].join('+')
}

export function ariaAtalho(atalho: string, mac = ehMac()): string {
  if (mac)
    return teclas(atalho, ORDEM_MAC)
      .map((c) => TECLAS[c] ?? c)
      .join('+')
  const nomes = teclas(atalho, ORDEM_PC).map((c) => TECLAS_PC[c] ?? c)
  return [...new Set(nomes)].join('+')
}

export interface ItemMenu {
  rotulo: string
  icone?: NomeIcone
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
  aberto: abertoFora,
  aoMudar,
}: {
  itens: ItemMenu[]
  rotulo: string
  icone?: NomeIcone
  gatilho?: ReactNode
  className?: string
  classeBase?: string
  aberto?: boolean
  aoMudar?: (aberto: boolean) => void
}) {
  const [abertoDentro, setAbertoDentro] = useState(false)
  const aberto = abertoFora ?? abertoDentro
  const setAberto = (v: boolean | ((x: boolean) => boolean)) => {
    const novo = typeof v === 'function' ? v(aberto) : v
    setAbertoDentro(novo)
    aoMudar?.(novo)
  }
  const botao = useRef<HTMLButtonElement>(null)
  const fecha = useCallback(() => {
    setAbertoDentro(false)
    aoMudar?.(false)
  }, [aoMudar])
  const { balao, pos } = useBalao(aberto, fecha, botao)
  const validos = itens.filter((i) => !i.desativado)
  if (!itens.length) return null
  const foca = (tecla: string) => {
    const bts = [...(balao.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
    const i = bts.indexOf(document.activeElement as HTMLButtonElement)
    const alvo = indiceMenu(tecla, i, bts.length)
    if (alvo !== null) bts[alvo]?.focus()
  }
  return (
    <>
      <button
        ref={botao}
        type="button"
        className={`${classeBase ?? (gatilho ? 'botao botao-fantasma botao-p' : 'botao-icone')} ${className}`}
        aria-label={rotulo}
        aria-haspopup="menu"
        aria-expanded={aberto}
        data-dica={gatilho ? undefined : rotulo}
        onClick={(e) => {
          e.stopPropagation()
          setAberto((v) => !v)
          requestAnimationFrame(() =>
            balao.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus(),
          )
        }}
      >
        {gatilho ?? <Icone nome={icone} tamanho={16} />}
      </button>
      <Balao aberto={aberto} pos={pos} balao={balao} rotulo={rotulo} className="balao-menu">
        <div
          role="menu"
          tabIndex={-1}
          onKeyDown={(e) => {
            if (e.key === 'Tab') {
              fecha()
              botao.current?.focus()
              return
            }
            if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) foca(e.key)
            else if (e.key === 'Escape') {
              fecha()
              botao.current?.focus()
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
                aria-keyshortcuts={i.atalho ? ariaAtalho(i.atalho) : undefined}
                className={`menu-item ${i.perigo ? 'perigo' : ''}`}
                disabled={i.desativado}
                onClick={(e) => {
                  e.stopPropagation()
                  fecha()
                  i.faz()
                }}
              >
                {i.icone && <Icone nome={i.icone} tamanho={15} />}
                {i.rotulo}
                {i.atalho && <kbd className="menu-kbd">{rotuloAtalho(i.atalho)}</kbd>}
              </button>
            </div>
          ))}
          {!validos.length && <p className="discreto pequeno menu-vazio">{translate('ui.menu.empty')}</p>}
        </div>
      </Balao>
    </>
  )
}
