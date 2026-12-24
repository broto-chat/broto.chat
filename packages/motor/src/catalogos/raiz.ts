import { createTranslator, type WorkspaceLanguage } from '@broto/tipos'
import { en } from './en/raiz'
import { ptBR } from './pt-BR/raiz'

export type ChaveRaiz = keyof typeof en

const tradutores = new Map<WorkspaceLanguage, ReturnType<typeof createTranslator<ChaveRaiz>>>()

export function tradutorRaiz(idioma?: WorkspaceLanguage) {
  const i = idioma ?? 'en'
  let t = tradutores.get(i)
  if (!t) {
    t = createTranslator<ChaveRaiz>({ en, 'pt-BR': ptBR }, i)
    tradutores.set(i, t)
  }
  return t
}

export type TRaiz = ReturnType<typeof tradutorRaiz>['t']
