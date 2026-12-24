import type { Agent } from '@broto/tipos'
import { Broto } from './Broto'
import type { Opcao } from './Escolha'

export const opcaoAgente = (a: Agent, sub?: string): Opcao => ({
  valor: a.id,
  rotulo: a.nome,
  ...(sub ? { sub } : {}),
  marca: <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={18} />,
})

export const opcoesAgentes = (agentes: Agent[], antes: Opcao[] = []): Opcao[] => [
  ...antes,
  ...agentes.map((a) => opcaoAgente(a, a.funcao || undefined)),
]
