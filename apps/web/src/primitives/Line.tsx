import type { ReactNode } from 'react'

export function Line({
  titulo,
  texto,
  children,
}: {
  titulo: ReactNode
  texto?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="linha-ajuste">
      <div className="item-textos">
        <span className="item-nome">{titulo}</span>
        {texto && <span className="item-sub">{texto}</span>}
      </div>
      {children}
    </div>
  )
}
