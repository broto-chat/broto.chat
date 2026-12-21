import type { Id } from './id'
import { comTextos } from './textosLazy'

export type Acesso = 'nenhum' | 'ler' | 'escrever'

const PADRAO_DO_GRUPO: [string, Acesso][] = [
  ['arquivos', 'escrever'],
  ['comandos', 'nenhum'],
  ['web', 'ler'],
  ['tarefas', 'escrever'],
  ['memoria', 'escrever'],
  ['computador', 'escrever'],
  ['cofre', 'ler'],
  ['wiki', 'escrever'],
  ['conversas', 'escrever'],
  ['gestao', 'nenhum'],
]

export const GRUPOS_FERRAMENTAS: { id: string; nome: string; descricao: string; padrao: Acesso }[] =
  PADRAO_DO_GRUPO.map(([id, padrao]) =>
    comTextos({ id, padrao }, { nome: `access.tools.${id}.name`, descricao: `access.tools.${id}.desc` }),
  )

const SO_POR_ESCOLHA = new Set(['gestao'])

export const ACESSOS_PADRAO: Record<string, Acesso> = Object.fromEntries(
  GRUPOS_FERRAMENTAS.filter((g) => !SO_POR_ESCOLHA.has(g.id)).map((g) => [g.id, g.padrao]),
)

export function acessoEfetivo(
  agente: { id: Id; acessos: Record<string, Acesso> },
  grupo: string,
  principalId: Id | null,
): Acesso {
  const definido = agente.acessos[grupo]
  if (definido) return definido
  if (grupo === 'gestao') return agente.id === principalId ? 'escrever' : 'nenhum'
  return GRUPOS_FERRAMENTAS.find((g) => g.id === grupo)?.padrao ?? 'nenhum'
}
