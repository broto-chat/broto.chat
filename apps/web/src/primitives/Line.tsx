import type { ReactNode } from 'react'

export function Line({
  title,
  text,
  children,
}: {
  title: ReactNode
  text?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="linha-ajuste">
      <div className="item-textos">
        <span className="item-nome">{title}</span>
        {text && <span className="item-sub">{text}</span>}
      </div>
      {children}
    </div>
  )
}
