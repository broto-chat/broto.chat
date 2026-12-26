import type { ReactNode } from 'react'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'

export function SettingsTop({
  titulo,
  texto,
  children,
}: {
  titulo: string
  texto?: string
  children?: ReactNode
}) {
  return (
    <header className="ajustes-topo">
      <h2>{titulo}</h2>
      {texto && <p>{texto}</p>}
      {children && <div className="ajustes-topo-acoes">{children}</div>}
    </header>
  )
}

export function SettingsTabs({
  rotulo,
  abas,
  atual,
}: {
  rotulo: string
  abas: { chave: string; nome: string; rota: string; contador?: number | undefined }[]
  atual: string
}) {
  const ws = useAppState((e) => e.ws)
  if (abas.length < 2) return null
  return (
    <nav className="ajustes-abas" aria-label={rotulo}>
      {abas.map((a) => (
        <button
          key={a.chave}
          type="button"
          className={atual === a.chave ? 'sel' : ''}
          aria-current={atual === a.chave ? 'page' : undefined}
          onClick={() => go(`/w/${ws}/settings/${a.rota}`)}
        >
          {a.nome}
          {a.contador ? <span>{a.contador}</span> : null}
        </button>
      ))}
    </nav>
  )
}
