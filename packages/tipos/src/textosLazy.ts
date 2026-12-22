import { traduz } from './i18n'

export function comTextos<B extends object, K extends string>(
  base: B,
  textos: Record<K, string>,
  parametros?: Record<string, string | number>,
): B & Record<K, string> {
  const saida = { ...base } as B & Record<K, string>
  for (const campo of Object.keys(textos) as K[]) {
    const chave = textos[campo]
    Object.defineProperty(saida, campo, {
      enumerable: true,
      configurable: true,
      get: () => traduz(chave, parametros),
    })
  }
  return saida
}
