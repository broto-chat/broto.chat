import { criaTradutor, type Idioma } from '@broto/tipos'
import { en } from './en/nucleo'
import { ptBR } from './pt-BR/nucleo'

export type ChaveNucleo = keyof typeof en

const tradutores = new Map<Idioma, ReturnType<typeof criaTradutor<ChaveNucleo>>>()

export function tradutorNucleo(idioma?: Idioma) {
  const i = idioma ?? 'en'
  let t = tradutores.get(i)
  if (!t) {
    t = criaTradutor<ChaveNucleo>({ en, 'pt-BR': ptBR }, i)
    tradutores.set(i, t)
  }
  return t
}

export type TNucleo = ReturnType<typeof tradutorNucleo>['t']
