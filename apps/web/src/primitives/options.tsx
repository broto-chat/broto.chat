import type { Agent } from '@broto/types'
import { Broto } from './Broto'
import type { Option } from './Choice'

export const agentOption = (a: Agent, sub?: string): Option => ({
  valor: a.id,
  rotulo: a.nome,
  ...(sub ? { sub } : {}),
  marca: <Broto color={a.cor} agentId={a.id} expression={a.expressao} size={18} />,
})

export const agentOptions = (agents: Agent[], before: Option[] = []): Option[] => [
  ...before,
  ...agents.map((a) => agentOption(a, a.funcao || undefined)),
]
