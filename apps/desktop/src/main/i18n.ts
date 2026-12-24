import { type Catalog, createTranslator, type Parameters, screenLanguage } from '@broto/types'
import { en, ptBR } from './i18nCatalogs'

type Key = keyof typeof en

let translator = createTranslator<Key>({ en, 'pt-BR': ptBR as Catalog<Key> }, 'en')
let current: 'en' | 'pt-BR' = 'en'

export function setLanguage(request: string | null | undefined) {
  current = screenLanguage(request) === 'pt-BR' ? 'pt-BR' : 'en'
  translator = createTranslator<Key>({ en, 'pt-BR': ptBR as Catalog<Key> }, current)
}

export const currentLocale = () => current

export const tr = (key: Key, parameters?: Parameters) => translator.t(key, parameters)

export const translatePlural = (key: string, n: number, parameters?: Parameters) =>
  translator.plural(key, n, parameters)
