import { createTranslator, type WorkspaceLanguage } from '@broto/types'
import { en } from './en/core'
import { ptBR } from './pt-BR/core'

export type CoreKey = keyof typeof en

const translators = new Map<WorkspaceLanguage, ReturnType<typeof createTranslator<CoreKey>>>()

export function coreTranslator(language?: WorkspaceLanguage) {
  const i = language ?? 'en'
  let t = translators.get(i)
  if (!t) {
    t = createTranslator<CoreKey>({ en, 'pt-BR': ptBR }, i)
    translators.set(i, t)
  }
  return t
}

export type TCore = ReturnType<typeof coreTranslator>['t']
