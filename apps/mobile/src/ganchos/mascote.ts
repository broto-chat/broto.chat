import { agendador, marcaVivo, registraBroto } from '../lib/brotoVivo'
import { useSincroniza } from './interno'

type AlvoDoReator = Parameters<typeof registraBroto>[1]
type AlvoDoAgendador = Parameters<typeof agendador.registra>[0]

export function useConfiguracaoDoMascote<C extends Record<string, unknown>>(
  aplica: (c: C) => void,
  config: C,
) {
  useSincroniza(() => aplica(config), Object.values(config))
}

export function useReacoesDoMascote(
  agenteId: string | undefined,
  chave: object,
  alvo: (agenteId: string) => AlvoDoReator,
) {
  useSincroniza(() => (agenteId ? registraBroto(agenteId, alvo(agenteId)) : undefined), [agenteId, chave])
}

export function useGestosDoMascote(
  agenteId: string | null,
  chave: object,
  alvo: (agenteId: string) => AlvoDoAgendador,
  chaves: readonly unknown[] = [],
) {
  useSincroniza(() => {
    if (!agenteId) return
    const tira = marcaVivo(chave, agenteId)
    const sai = agendador.registra(alvo(agenteId))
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
