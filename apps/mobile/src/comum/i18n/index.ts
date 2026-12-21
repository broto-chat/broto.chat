import { criaTradutor, type Idioma, idiomaDaTela, type Parametros } from '@broto/tipos'
import { leEstado } from '@/cliente/estado'
import { type Chave, en } from './en'
import { ptBR } from './pt-BR'

const catalogos = { en, 'pt-BR': ptBR }

const tradutores = new Map<string, ReturnType<typeof criaTradutor<Chave>>>()

const idiomaDoAparelho = () => idiomaDaTela(Intl.DateTimeFormat().resolvedOptions().locale)

export const idiomaAtual = (): Idioma => {
  const da = leEstado().pessoa?.idioma
  return da ? idiomaDaTela(da) : idiomaDoAparelho()
}

export function t(chave: Chave, parametros?: Parametros): string {
  const idioma = idiomaAtual()
  let tradutor = tradutores.get(idioma)
  if (!tradutor) {
    tradutor = criaTradutor<Chave>(catalogos, idioma)
    tradutores.set(idioma, tradutor)
  }
  return tradutor.t(chave, parametros)
}

export type { Chave }

export function tp(chave: string, n: number, parametros?: Parametros): string {
  const idioma = idiomaAtual()
  let tradutor = tradutores.get(idioma)
  if (!tradutor) {
    tradutor = criaTradutor<Chave>(catalogos, idioma)
    tradutores.set(idioma, tradutor)
  }
  return tradutor.plural(chave, n, parametros)
}
