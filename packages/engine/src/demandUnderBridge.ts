import { englishTool, type Id } from '@broto/types'
import { definitionUse, SEARCH_TOOLS, USE_TOOL } from './toolSearch'

interface BridgeDefinition {
  nome: string
  descricao: string
  parametros: Record<string, unknown>
}

export interface RunBridge {
  execucaoId: Id
  ferramentas: BridgeDefinition[]
  chama: (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<{ texto: string; imagem?: string; erro?: boolean }>
}

const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}

export function demandUnderBridge(o: {
  execucaoId: Id
  kit: BridgeDefinition[]
  adiados: Set<string>
  chama: RunBridge['chama']
}): RunBridge {
  return {
    execucaoId: o.execucaoId,
    ferramentas: [
      ...o.kit
        .filter((f) => !o.adiados.has(f.nome))
        .map(({ nome, descricao, parametros }) => ({ nome, descricao, parametros })),
      ...(o.adiados.size ? [definitionUse()] : []),
    ],
    chama: async (given, args) => {
      const name = englishTool(given)
      if (name !== USE_TOOL) return o.chama(name, args)
      const target = String(args.nome ?? '')
      if (!o.adiados.has(target))
        return {
          texto: `There is no tool ${target} in this agent's apps. Search with ${SEARCH_TOOLS}.`,
          erro: true,
        }
      return o.chama(target, object(args.argumentos))
    },
  }
}

export const withIndex = (system: string, index: string) => (index ? `${system}\n\n${index}` : system)
