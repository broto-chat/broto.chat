import { criaTradutor, type Idioma } from '@broto/tipos'
import { en, ptBR } from './catalogos'

type Chave = keyof typeof en

const monta = (idioma: Idioma) => criaTradutor<Chave>({ en, 'pt-BR': ptBR }, idioma)

let ativo = monta('en')

export const defineIdioma = (idioma: Idioma) => {
  ativo = monta(idioma)
}

export const t = (chave: Chave, parametros?: Record<string, string | number>) => ativo.t(chave, parametros)
