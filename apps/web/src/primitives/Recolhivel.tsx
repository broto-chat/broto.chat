import type { ReactNode } from 'react'
import { Icon } from './Icon'

export function Recolhivel({
  title,
  summary,
  children,
}: {
  title: string
  summary?: string | undefined
  children: ReactNode
}) {
  return (
    <details className="recolhivel">
      <summary>
        <span className="recolhivel-titulo">{title}</span>
        {summary && <span className="recolhivel-resumo">{summary}</span>}
        <span className="recolhivel-seta" aria-hidden="true">
          <Icon name="direita" size={14} />
        </span>
      </summary>
      <div className="recolhivel-corpo">{children}</div>
    </details>
  )
}
