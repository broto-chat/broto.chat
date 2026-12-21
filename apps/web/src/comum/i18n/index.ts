import { criaTradutor, type Idioma, idiomaDaTela, type Parametros, primeiroIdiomaDaTela } from '@broto/tipos'
import { ouveEstado, pega, useEstado } from '../../cliente/store'
import { en } from './catalogos/en'
import { ptBR } from './catalogos/pt-BR'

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

export function useT() {
  const idioma = useEstado((e) => e.conta?.pessoa?.idioma)
  return tradutorDe(escolhido(idioma))
}

export function ligaIdiomaAoStore() {
  const aplica = () => document.documentElement.setAttribute('lang', idiomaAtual())
  aplica()
  ouveEstado(aplica)
}
