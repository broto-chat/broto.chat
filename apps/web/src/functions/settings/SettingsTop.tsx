import type { ReactNode } from 'react'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'

export function SettingsTop({
  title,
  text,
  children,
}: {
  title: string
  text?: string
  children?: ReactNode
}) {
  return (
    <header className="ajustes-topo">
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {children && <div className="ajustes-topo-acoes">{children}</div>}
    </header>
  )
}

export function SettingsTabs({
  label,
  tabs,
  current,
}: {
  label: string
  tabs: { chave: string; nome: string; rota: string; contador?: number | undefined }[]
  current: string
}) {
  const ws = useAppState((e) => e.ws)
  if (tabs.length < 2) return null
  return (
    <nav className="ajustes-abas" aria-label={label}>
      {tabs.map((a) => (
        <button
          key={a.chave}
          type="button"
          className={current === a.chave ? 'sel' : ''}
          aria-current={current === a.chave ? 'page' : undefined}
          onClick={() => go(`/w/${ws}/settings/${a.rota}`)}
        >
          {a.nome}
          {a.contador ? <span>{a.contador}</span> : null}
        </button>
      ))}
    </nav>
  )
}
