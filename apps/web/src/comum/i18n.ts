import {
  createTranslator,
  type Parameters,
  registerTranslator,
  screenFirstLanguage,
  screenLanguage,
  type WorkspaceLanguage,
} from '@broto/types'
import { pega, useEstado } from '../cliente/store'
import { en } from './i18n/catalogos/en'
import { ptBR } from './i18n/catalogos/pt-BR'

export type Chave = keyof typeof en

const tradutores = new Map<WorkspaceLanguage, ReturnType<typeof createTranslator<Chave>>>()

function tradutorDe(idioma: WorkspaceLanguage) {
  let t = tradutores.get(idioma)
  if (!t) {
    t = createTranslator<Chave>({ en, 'pt-BR': ptBR }, idioma)
    tradutores.set(idioma, t)
  }
  return t
}

const doNavegador = (): WorkspaceLanguage =>
  screenFirstLanguage(typeof navigator === 'undefined' ? [] : (navigator.languages ?? []))

const escolhido = (idioma: WorkspaceLanguage | undefined): WorkspaceLanguage =>
  idioma ? screenLanguage(idioma) : doNavegador()

export const idiomaAtual = (): WorkspaceLanguage => escolhido(pega().conta?.pessoa?.idioma)

export function t(chave: Chave, parametros?: Parameters) {
  return tradutorDe(idiomaAtual()).t(chave, parametros)
}

export function plural(chave: string, n: number, parametros?: Parameters) {
  return tradutorDe(idiomaAtual()).plural(chave, n, parametros)
}

registerTranslator({ t: (chave, parametros) => t(chave as Chave, parametros), plural, idioma: idiomaAtual })

export function useT() {
  const idioma = useEstado((e) => e.conta?.pessoa?.idioma)
  return tradutorDe(escolhido(idioma))
}
