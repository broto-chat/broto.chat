import { type ReactNode, useRef } from 'react'
import { useCardPointer } from './pointer'

export const busyAgent = (state?: string) => state === 'thinking' || state === 'working'

export function CardWithPointer({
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
  useCardPointer(ref, agente.pausado ? undefined : agente.id, {
    expressao: agente.expressao,
    ocupado: busyAgent(agente.estado),
    rapido,
  })
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  )
}
