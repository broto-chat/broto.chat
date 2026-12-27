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
  agent,
  className,
  onClick,
  children,
}: {
  agent: PointedAgent
  className?: string
  onClick: () => void
  children: ReactNode
}) {
  const ref = useAgentPointer<HTMLButtonElement>(agent, true)
  return (
    <button ref={ref} type="button" className={className} onClick={onClick}>
      {children}
    </button>
  )
}

export function CardWithPointer({
  agent,
  className,
  quick = true,
  children,
}: {
  agent: PointedAgent
  className?: string
  quick?: boolean
  children: ReactNode
}) {
  const ref = useAgentPointer<HTMLDivElement>(agent, quick)
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  )
}
