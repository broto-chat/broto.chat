import {
  createTranslator,
  type Parameters,
  registerTranslator,
  screenLanguage,
  type WorkspaceLanguage,
} from '@broto/types'
import { readState } from '@/client/state'
import { en, type Key } from './en'
import { ptBR } from './pt-BR'

const catalogs = { en, 'pt-BR': ptBR }

const translators = new Map<WorkspaceLanguage, ReturnType<typeof createTranslator<Key>>>()

const deviceLanguage = () => screenLanguage(Intl.DateTimeFormat().resolvedOptions().locale)

export const currentLanguage = (): WorkspaceLanguage => {
  const personLanguage = readState().pessoa?.idioma
  return personLanguage ? screenLanguage(personLanguage) : deviceLanguage()
}

const currentTranslator = () => {
  const language = currentLanguage()
  let translator = translators.get(language)
  if (!translator) {
    translator = createTranslator<Key>(catalogs, language)
    translators.set(language, translator)
  }
  return translator
}

registerTranslator({
  t: (key, parameters) => currentTranslator().t(key as Key, parameters),
  plural: (key, n, parameters) => currentTranslator().plural(key, n, parameters),
  idioma: currentLanguage,
})

export const t = (key: Key, parameters?: Parameters) => currentTranslator().t(key, parameters)

export const tp = (key: string, n: number, parameters?: Parameters) =>
  currentTranslator().plural(key, n, parameters)

export type { Key as Chave }
