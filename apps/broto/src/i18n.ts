import { createTranslator, type WorkspaceLanguage } from '@broto/types'
import { en, ptBR } from './catalogos'

type Chave = keyof typeof en

const monta = (idioma: WorkspaceLanguage) => createTranslator<Chave>({ en, 'pt-BR': ptBR }, idioma)

let ativo = monta('en')

export const defineIdioma = (idioma: WorkspaceLanguage) => {
  ativo = monta(idioma)
}

export const t = (chave: Chave, parametros?: Record<string, string | number>) => ativo.t(chave, parametros)
