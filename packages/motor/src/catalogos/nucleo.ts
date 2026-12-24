import { createTranslator, type WorkspaceLanguage } from '@broto/tipos'
import { en } from './en/nucleo'
import { ptBR } from './pt-BR/nucleo'

export type ChaveNucleo = keyof typeof en

const tradutores = new Map<WorkspaceLanguage, ReturnType<typeof createTranslator<ChaveNucleo>>>()

export function tradutorNucleo(idioma?: WorkspaceLanguage) {
  const i = idioma ?? 'en'
  let t = tradutores.get(i)
  if (!t) {
    t = createTranslator<ChaveNucleo>({ en, 'pt-BR': ptBR }, i)
    tradutores.set(i, t)
  }
  return t
}

export type TNucleo = ReturnType<typeof tradutorNucleo>['t']
