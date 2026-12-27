import { createContext, type ReactNode, useContext, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'

export function TitleHint({ text }: { text?: string }) {
  if (!text) return null
  return (
    <button type="button" className="dica dica-titulo" data-dica={text} aria-label={text}>
      <Icon name="ajuda" size={14} />
    </button>
  )
}

export interface NavItem {
  chave: string
  rotulo: string
  icone?: string
  marca?: ReactNode
  contador?: number
}

export function PageWithNav({
  title,
  groups,
  current,
  onGo,
  children,
  width = 'media',
  root = false,
  onBack,
  top: topo,
  before,
  footer,
}: {
  title: string
  groups: { titulo?: string; itens: NavItem[] }[]
  current: string
  onGo: (key: string) => void
  children: ReactNode
  width?: 'media' | 'larga'
  root?: boolean
  onBack?: () => void
  top?: ReactNode
  before?: ReactNode
  footer?: ReactNode
}) {
  const label = groups.flatMap((g) => g.itens).find((i) => i.chave === current)?.rotulo
  return (
    <div className={`pagina-nav ${root ? 'na-raiz' : 'na-secao'}`}>
      <nav className="pagina-nav-lado" aria-label={title}>
        {before}
        <p className="pagina-nav-titulo">{title}</p>
        {topo}
        {groups.map((g, i) => (
          <div key={g.titulo ?? i} className="pagina-nav-grupo">
            {g.titulo && <p className="pagina-nav-grupo-titulo">{g.titulo}</p>}
            {g.itens.map((it) => (
              <button
                key={`${it.chave}:${it.rotulo}`}
                type="button"
                className={`pagina-nav-item ${current === it.chave ? 'sel' : ''}`}
                aria-current={current === it.chave ? 'page' : undefined}
                onClick={() => onGo(it.chave)}
              >
                {it.marca ?? (it.icone ? <Icon name={it.icone} size={16} /> : null)}
                <span>{it.rotulo}</span>
                {it.contador ? <span className="pagina-nav-contador">{it.contador}</span> : null}
                <Icon name="direita" size={14} className="so-celular pagina-nav-seta" />
              </button>
            ))}
          </div>
        ))}
        {footer}
      </nav>
      <div className="pagina-nav-conteudo">
        <div className={`pagina-nav-coluna ${width}`}>
          {onBack && (
            <button type="button" className="pagina-nav-voltar so-celular" onClick={onBack}>
              <Icon name="esquerda" size={16} /> {title}
              <span className="discreto"> · {label}</span>
            </button>
          )}
          {children}
        </div>
      </div>
    </div>
  )
}

export function SectionTop({
  title,
  text,
  children,
}: {
  title: string
  text?: string
  children?: ReactNode
}) {
  return (
    <header className="topo-secao">
      <div>
        <h1>
          {title}
          <TitleHint text={text} />
        </h1>
      </div>
      {children && <div className="topo-secao-acoes">{children}</div>}
    </header>
  )
}

const ActionPlace = createContext<HTMLElement | null>(null)

export function PageActions({ children }: { children: ReactNode }) {
  const place = useContext(ActionPlace)
  return place ? createPortal(children, place) : null
}

export function SectionPage({
  title,
  tabs,
  current,
  onGo,
  children,
}: {
  title: string
  tabs: NavItem[]
  current: string
  onGo: (key: string) => void
  children: ReactNode
}) {
  const [place, setPlace] = useState<HTMLElement | null>(null)
  return (
    <div className="secoes">
      <header className="secoes-topo">
        <h1>{title}</h1>
        <nav className="secoes-abas" aria-label={title}>
          {tabs.map((it) => (
            <button
              key={it.chave}
              type="button"
              className={current === it.chave ? 'sel' : ''}
              aria-current={current === it.chave ? 'page' : undefined}
              onClick={() => onGo(it.chave)}
            >
              {it.rotulo}
            </button>
          ))}
        </nav>
        <div ref={setPlace} className="secoes-acoes" />
      </header>
      <ActionPlace value={place}>
        <div className="secoes-corpo">{children}</div>
      </ActionPlace>
    </div>
  )
}
