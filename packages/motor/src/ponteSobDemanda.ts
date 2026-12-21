import type { Id } from '@broto/tipos'
import { BUSCAR_FERRAMENTAS, definicaoUsar, USAR_FERRAMENTA } from './buscaFerramentas'

interface DefinicaoDaPonte {
  nome: string
  descricao: string
  parametros: Record<string, unknown>
}

export interface PonteDaExecucao {
  execucaoId: Id
  ferramentas: DefinicaoDaPonte[]
  chama: (
    nome: string,
    argumentos: Record<string, unknown>,
  ) => Promise<{ texto: string; imagem?: string; erro?: boolean }>
}

const objeto = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

export function ponteSobDemanda(o: {
  execucaoId: Id
  kit: DefinicaoDaPonte[]
  adiados: Set<string>
  chama: PonteDaExecucao['chama']
}): PonteDaExecucao {
  return {
    execucaoId: o.execucaoId,
    ferramentas: [
      ...o.kit
        .filter((f) => !o.adiados.has(f.nome))
        .map(({ nome, descricao, parametros }) => ({ nome, descricao, parametros })),
      ...(o.adiados.size ? [definicaoUsar()] : []),
    ],
    chama: async (nome, argumentos) => {
      if (nome !== USAR_FERRAMENTA) return o.chama(nome, argumentos)
      const alvo = String(argumentos.nome ?? '')
      if (!o.adiados.has(alvo))
        return {
          texto: `There is no tool ${alvo} in this agent's apps. Search with ${BUSCAR_FERRAMENTAS}.`,
          erro: true,
        }
      return o.chama(alvo, objeto(argumentos.argumentos))
    },
  }
}

export const comIndice = (sistema: string, indice: string) => (indice ? `${sistema}\n\n${indice}` : sistema)
