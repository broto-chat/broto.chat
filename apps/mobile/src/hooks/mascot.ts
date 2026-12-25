import { useSincroniza } from './internal'

export function useConfiguracaoDoMascote<C extends Record<string, unknown>>(
  aplica: (c: C) => void,
  config: C,
) {
  useSincroniza(() => aplica(config), Object.values(config))
}

export function useReacoesDoMascote<A>(
  registra: (agenteId: string, alvo: A) => () => void,
  agenteId: string | undefined,
  chave: object,
  alvo: (agenteId: string) => A,
) {
  useSincroniza(() => (agenteId ? registra(agenteId, alvo(agenteId)) : undefined), [agenteId, chave])
}

export interface Gestos<A> {
  registra(alvo: A): () => void
  marcaVivo(chave: object, agenteId: string): () => void
}

export function useGestosDoMascote<A>(
  gestos: Gestos<A>,
  agenteId: string | null,
  chave: object,
  alvo: (agenteId: string) => A,
  chaves: readonly unknown[] = [],
) {
  useSincroniza(() => {
    if (!agenteId) return
    const tira = gestos.marcaVivo(chave, agenteId)
    const sai = gestos.registra(alvo(agenteId))
    return () => {
      tira()
      sai()
    }
  }, [agenteId, chave, ...chaves])
}

export function useReacaoPedida(reacao: string | undefined, toca: (r: string) => void) {
  useSincroniza(() => {
    if (reacao) toca(reacao)
  }, [reacao])
}
