import { type ReactNode, useRef } from 'react'
import { useCardPointer } from './pointer'

export const busyAgent = (state?: string) => state === 'thinking' || state === 'working'

interface PointedAgent {
  id: string
  estado?: string
  expressao?: string | undefined
  pausado?: boolean
}

function useAgentPointer<T extends HTMLElement>(agent: PointedAgent, quick: boolean) {
  const ref = useRef<T>(null)
  useCardPointer(ref, agent.pausado ? undefined : agent.id, {
    expressao: agent.expressao,
    ocupado: busyAgent(agent.estado),
    rapido: quick,
  })
  return ref
}

export function ButtonWithPointer({
  agente,
  className,
  onClick,
  children,
}: {
  agente: PointedAgent
  className?: string
  onClick: () => void
  children: ReactNode
}) {
  const ref = useAgentPointer<HTMLButtonElement>(agente, true)
  return (
    <button ref={ref} type="button" className={className} onClick={onClick}>
      {children}
    </button>
  )
}

export function CardWithPointer({
  agente,
  className,
  rapido = true,
  children,
}: {
  agente: PointedAgent
  className?: string
  rapido?: boolean
  children: ReactNode
}) {
  const ref = useAgentPointer<HTMLDivElement>(agente, rapido)
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  )
}
