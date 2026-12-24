import type { ReactNode } from 'react'
import { Icone } from './Icone'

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
          <Icone nome="direita" tamanho={14} />
        </span>
      </summary>
      <div className="recolhivel-corpo">{children}</div>
    </details>
  )
}
