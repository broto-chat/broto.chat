import { traduz } from './i18n'

export function registroTraduzido<K extends string>(chaves: Record<K, string>): Record<K, string> {
  const saida = {} as Record<K, string>
  for (const k of Object.keys(chaves) as K[]) {
    const chave = chaves[k]
    Object.defineProperty(saida, k, {
      enumerable: true,
      configurable: true,
      get: () => (chave ? traduz(chave) : ''),
    })
  }
  return saida
}
