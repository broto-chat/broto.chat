import type { ReactNode } from 'react'
import { Icon } from './Icon'

export function Recolhivel({
  titulo,
  resumo,
  children,
}: {
  titulo: string
  resumo?: string | undefined
  children: ReactNode
}) {
  return (
    <details className="recolhivel">
      <summary>
        <span className="recolhivel-titulo">{titulo}</span>
        {resumo && <span className="recolhivel-resumo">{resumo}</span>}
        <span className="recolhivel-seta" aria-hidden="true">
          <Icon nome="direita" tamanho={14} />
        </span>
      </summary>
      <div className="recolhivel-corpo">{children}</div>
    </details>
  )
}
