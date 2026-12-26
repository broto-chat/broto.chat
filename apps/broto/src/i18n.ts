import { createTranslator, type WorkspaceLanguage } from '@broto/types'
import { en, ptBR } from './catalogs'

type Key = keyof typeof en

const build = (language: WorkspaceLanguage) => createTranslator<Key>({ en, 'pt-BR': ptBR }, language)

let active = build('en')

export const setLanguage = (language: WorkspaceLanguage) => {
  active = build(language)
}

export const t = (key: Key, parameters?: Record<string, string | number>) => active.t(key, parameters)
