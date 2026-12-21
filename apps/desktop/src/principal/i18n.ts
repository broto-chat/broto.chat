import { type Catalogo, criaTradutor, idiomaDaTela, type Parametros } from '@broto/tipos'
import { en, ptBR } from './i18nCatalogos'

type Chave = keyof typeof en

let tradutor = criaTradutor<Chave>({ en, 'pt-BR': ptBR as Catalogo<Chave> }, 'en')
let atual: 'en' | 'pt-BR' = 'en'

export function defineIdioma(pedido: string | null | undefined) {
  atual = idiomaDaTela(pedido) === 'pt-BR' ? 'pt-BR' : 'en'
  tradutor = criaTradutor<Chave>({ en, 'pt-BR': ptBR as Catalogo<Chave> }, atual)
}

export const localeAtual = () => atual

export const tr = (chave: Chave, parametros?: Parametros) => tradutor.t(chave, parametros)

export const traduzPlural = (chave: string, n: number, parametros?: Parametros) =>
  tradutor.plural(chave, n, parametros)
