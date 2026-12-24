import { type Catalog, createTranslator, type Parameters, screenLanguage } from '@broto/types'
import { en, ptBR } from './i18nCatalogos'

type Chave = keyof typeof en

let tradutor = createTranslator<Chave>({ en, 'pt-BR': ptBR as Catalog<Chave> }, 'en')
let atual: 'en' | 'pt-BR' = 'en'

export function defineIdioma(pedido: string | null | undefined) {
  atual = screenLanguage(pedido) === 'pt-BR' ? 'pt-BR' : 'en'
  tradutor = createTranslator<Chave>({ en, 'pt-BR': ptBR as Catalog<Chave> }, atual)
}

export const localeAtual = () => atual

export const tr = (chave: Chave, parametros?: Parameters) => tradutor.t(chave, parametros)

export const traduzPlural = (chave: string, n: number, parametros?: Parameters) =>
  tradutor.plural(chave, n, parametros)
