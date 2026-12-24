import { type ReactNode, useRef } from 'react'
import { usePonteiroNoCard } from './ponteiro'

export const agenteOcupado = (estado?: string) => estado === 'thinking' || estado === 'working'

export function CartaoComPonteiro({
  agente,
  className,
  rapido = true,
  children,
}: {
  agente: { id: string; estado?: string; expressao?: string | undefined; pausado?: boolean }
  className?: string
  rapido?: boolean
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  usePonteiroNoCard(ref, agente.pausado ? undefined : agente.id, {
    expressao: agente.expressao,
    ocupado: agenteOcupado(agente.estado),
    rapido,
  })
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  )
}
