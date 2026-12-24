import { agentColor } from '@broto/tokens'
import { type NoteType, screenLocale, type WikiPage } from '@broto/types'
import type { ReactNode } from 'react'
import { type Key, t, useT } from '../../../common/i18n'
import { Icon, type IconName } from '../../../primitives/Icon'

export const sort = (x: WikiPage, y: WikiPage) =>
  Number(y.fixada) - Number(x.fixada) || y.atualizadoEm - x.atualizadoEm

export const fmt = { format: (n: number) => new Intl.NumberFormat(screenLocale()).format(n) }
export const clear = (s: string) =>
  s
    .replace(/\[\[([^\]|]+)(\|[^\]]*)?\]\]/g, '$1')
    .replace(/[#*`>_]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
export const tokens = (n: number) => t('library.brain.tokens', { n: fmt.format(n) })

export function Point({ cor }: { cor: string }) {
  return <span className="cerebro-ponto" style={{ background: agentColor[cor] ?? agentColor.ouro }} />
}

export function CommonReturn({ abre }: { abre: (p: null) => void }) {
  const { t } = useT()
  return (
    <button type="button" className="link-botao so-celular" onClick={() => abre(null)}>
      <Icon nome="esquerda" tamanho={14} /> {t('library.tab.brain')}
    </button>
  )
}

export function ChipType({ tipo }: { tipo: NoteType }) {
  return (
    <span
      className="cerebro-chip"
      style={{ '--cor': agentColor[tipo.cor] ?? agentColor.ouro } as React.CSSProperties}
    >
      <Icon nome={iconOr(tipo.icone, 'pontos')} tamanho={12} />
      {tipo.nome}
    </span>
  )
}

export const WRITING: Record<NoteType['escrita'], Key> = {
  livre: 'library.brain.write.free',
  revisao: 'library.brain.write.review',
  pessoas: 'library.brain.write.people',
}

export type CommonAuthor = (type: string, who: string | null) => { nome: string } | undefined

export function Notice({ icone, papel, children }: { icone: IconName; papel: string; children: ReactNode }) {
  return (
    <div className={`cerebro-aviso papel-${papel}`}>
      <Icon nome={icone} tamanho={15} />
      {children}
    </div>
  )
}

export const VIEWS = ['_revisar', '_saude', '_regras'] as const
export type Seen = (typeof VIEWS)[number]
