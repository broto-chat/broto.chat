import { createTranslator, type WorkspaceLanguage } from '@broto/tipos'
import { en } from './en/root'
import { ptBR } from './pt-BR/root'

export type RootKey = keyof typeof en

const translators = new Map<WorkspaceLanguage, ReturnType<typeof createTranslator<RootKey>>>()

export function rootTranslator(language?: WorkspaceLanguage) {
  const i = language ?? 'en'
  let t = translators.get(i)
  if (!t) {
    t = createTranslator<RootKey>({ en, 'pt-BR': ptBR }, i)
    translators.set(i, t)
  }
  return t
}

export type TRoot = ReturnType<typeof rootTranslator>['t']
