import { catalogosDoTipos } from './textos'
import type { Idioma } from './workspace'

export const IDIOMA_PADRAO: Idioma = 'en'

export const IDIOMAS_DA_TELA: readonly Idioma[] = ['en', 'pt-BR']

export type Parametros = Record<string, string | number>

export type Catalogo<K extends string = string> = Readonly<Record<K, string>>

export function idiomaDaTela(pedido: string | null | undefined): Idioma {
  const p = (pedido ?? '').toLowerCase()
  if (p === 'pt' || p.startsWith('pt-')) return 'pt-BR'
  if (p === 'en' || p.startsWith('en-')) return 'en'
  return IDIOMA_PADRAO
}

export function primeiroIdiomaDaTela(pedidos: readonly string[]): Idioma {
  for (const p of pedidos) {
    const l = p.toLowerCase()
    if (l === 'pt' || l.startsWith('pt-') || l === 'en' || l.startsWith('en-')) return idiomaDaTela(l)
  }
  return IDIOMA_PADRAO
}

export function preenche(texto: string, parametros?: Parametros): string {
  if (!parametros) return texto
  return texto.replace(/\{(\w+)\}/g, (inteiro, nome: string) =>
    nome in parametros ? String(parametros[nome]) : inteiro,
  )
}

export function criaTradutor<K extends string>(
  catalogos: Record<'en' | 'pt-BR', Catalogo<K>>,
  idioma: Idioma,
) {
  const catalogo = idioma === 'pt-BR' ? catalogos['pt-BR'] : catalogos.en
  const regras = new Intl.PluralRules(idioma)
  const texto = (chave: K, parametros?: Parametros) =>
    preenche(catalogo[chave] ?? catalogos.en[chave], parametros)
  const plural = (chave: string, n: number, parametros?: Parametros) => {
    const todos = catalogo as Record<string, string | undefined>
    const base = catalogos.en as Record<string, string | undefined>
    const forma = `${chave}.${regras.select(n)}`
    const achado = todos[forma] ?? todos[`${chave}.other`] ?? base[forma] ?? base[`${chave}.other`] ?? chave
    return preenche(achado, { n, ...parametros })
  }
  return { t: texto, plural }
}

export interface Tradutor {
  t: (chave: string, parametros?: Parametros) => string
  plural: (chave: string, n: number, parametros?: Parametros) => string
  idioma: () => Idioma
}

let ativo: Tradutor | null = null

export const registraTradutor = (tradutor: Tradutor) => {
  ativo = tradutor
}

const padrao = criaTradutor<string>(catalogosDoTipos, IDIOMA_PADRAO)

export const traduz = (chave: string, parametros?: Parametros) =>
  ativo ? ativo.t(chave, parametros) : padrao.t(chave, parametros)

export const traduzPlural = (chave: string, n: number, parametros?: Parametros) =>
  ativo ? ativo.plural(chave, n, parametros) : padrao.plural(chave, n, parametros)

export const localeDaTela = (): Idioma => ativo?.idioma() ?? 'en'
