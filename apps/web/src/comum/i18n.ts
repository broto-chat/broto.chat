import {
  criaTradutor,
  type Idioma,
  idiomaDaTela,
  type Parametros,
  primeiroIdiomaDaTela,
  registraTradutor,
} from '@broto/tipos'
import { pega, useEstado } from '../cliente/store'
import { en } from './i18n/catalogos/en'
import { ptBR } from './i18n/catalogos/pt-BR'

export type Chave = keyof typeof en

const tradutores = new Map<Idioma, ReturnType<typeof criaTradutor<Chave>>>()

function tradutorDe(idioma: Idioma) {
  let t = tradutores.get(idioma)
  if (!t) {
    t = criaTradutor<Chave>({ en, 'pt-BR': ptBR }, idioma)
    tradutores.set(idioma, t)
  }
  return t
}

const doNavegador = (): Idioma =>
  primeiroIdiomaDaTela(typeof navigator === 'undefined' ? [] : (navigator.languages ?? []))

const escolhido = (idioma: Idioma | undefined): Idioma => (idioma ? idiomaDaTela(idioma) : doNavegador())

export const idiomaAtual = (): Idioma => escolhido(pega().conta?.pessoa?.idioma)

export function t(chave: Chave, parametros?: Parametros) {
  return tradutorDe(idiomaAtual()).t(chave, parametros)
}

export function plural(chave: string, n: number, parametros?: Parametros) {
  return tradutorDe(idiomaAtual()).plural(chave, n, parametros)
}

registraTradutor({ t: (chave, parametros) => t(chave as Chave, parametros), plural, idioma: idiomaAtual })

export function useT() {
  const idioma = useEstado((e) => e.conta?.pessoa?.idioma)
  return tradutorDe(escolhido(idioma))
}
