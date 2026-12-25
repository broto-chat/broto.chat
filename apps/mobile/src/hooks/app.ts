import { hideAsync } from 'expo-splash-screen'
import { useAoMontar, useSincroniza } from './internal'

export function useComecaOApp(comeca: () => Promise<void>) {
  useAoMontar(() => void comeca())
}

export function useEscondeAAbertura(pronta: boolean) {
  useSincroniza(() => {
    if (pronta) void hideAsync().catch(() => {})
  }, [pronta])
}

export function useToquesDosAvisos(ligado: boolean, ouve: () => () => void) {
  useSincroniza(() => (ligado ? ouve() : undefined), [ligado])
}
