import {
  createTranslator,
  type Parameters,
  registerTranslator,
  screenFirstLanguage,
  screenLanguage,
  type WorkspaceLanguage,
} from '@broto/types'
import { current, useAppState } from '../client/store'
import { en } from './i18n/catalogs/en'
import { ptBR } from './i18n/catalogs/pt-BR'

export type Key = keyof typeof en

const translators = new Map<WorkspaceLanguage, ReturnType<typeof createTranslator<Key>>>()

function translatorOf(language: WorkspaceLanguage) {
  let t = translators.get(language)
  if (!t) {
    t = createTranslator<Key>({ en, 'pt-BR': ptBR }, language)
    translators.set(language, t)
  }
  return t
}

const ofBrowser = (): WorkspaceLanguage =>
  screenFirstLanguage(typeof navigator === 'undefined' ? [] : (navigator.languages ?? []))

const chosen = (language: WorkspaceLanguage | undefined): WorkspaceLanguage =>
  language ? screenLanguage(language) : ofBrowser()

export const currentLanguage = (): WorkspaceLanguage => chosen(current().conta?.pessoa?.idioma)

export function t(key: Key, parameters?: Parameters) {
  return translatorOf(currentLanguage()).t(key, parameters)
}

export function plural(key: string, n: number, parameters?: Parameters) {
  return translatorOf(currentLanguage()).plural(key, n, parameters)
}

registerTranslator({ t: (key, parameters) => t(key as Key, parameters), plural, idioma: currentLanguage })

export function useT() {
  const language = useAppState((e) => e.conta?.pessoa?.idioma)
  return translatorOf(chosen(language))
}
