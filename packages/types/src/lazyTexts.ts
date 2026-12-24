import { translate } from './i18n'

export function withTexts<B extends object, K extends string>(
  base: B,
  texts: Record<K, string>,
  parameters?: Record<string, string | number>,
): B & Record<K, string> {
  const output = { ...base } as B & Record<K, string>
  for (const field of Object.keys(texts) as K[]) {
    const key = texts[field]
    Object.defineProperty(output, field, {
      enumerable: true,
      configurable: true,
      get: () => translate(key, parameters),
    })
  }
  return output
}
