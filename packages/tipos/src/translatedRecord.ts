import { translate } from './i18n'

export function translatedRecord<K extends string>(keys: Record<K, string>): Record<K, string> {
  const output = {} as Record<K, string>
  for (const k of Object.keys(keys) as K[]) {
    const key = keys[k]
    Object.defineProperty(output, k, {
      enumerable: true,
      configurable: true,
      get: () => (key ? translate(key) : ''),
    })
  }
  return output
}
