import { criaTradutor, type Idioma } from '@broto/tipos'
import { en } from './en/raiz'
import { ptBR } from './pt-BR/raiz'

export type ChaveRaiz = keyof typeof en

const tradutores = new Map<Idioma, ReturnType<typeof criaTradutor<ChaveRaiz>>>()

export function tradutorRaiz(idioma?: Idioma) {
  const i = idioma ?? 'en'
  let t = tradutores.get(i)
  if (!t) {
    t = criaTradutor<ChaveRaiz>({ en, 'pt-BR': ptBR }, i)
    tradutores.set(i, t)
  }
  return t
}

export type TRaiz = ReturnType<typeof tradutorRaiz>['t']
