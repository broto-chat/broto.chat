import { criaTradutor, type Idioma, idiomaDaTela, type Parametros, registraTradutor } from '@broto/tipos'
import { leEstado } from '@/cliente/estado'
import { type Chave, en } from './en'
import { ptBR } from './pt-BR'

const catalogos = { en, 'pt-BR': ptBR }

const tradutores = new Map<Idioma, ReturnType<typeof criaTradutor<Chave>>>()

const idiomaDoAparelho = () => idiomaDaTela(Intl.DateTimeFormat().resolvedOptions().locale)

export const idiomaAtual = (): Idioma => {
  const da = leEstado().pessoa?.idioma
  return da ? idiomaDaTela(da) : idiomaDoAparelho()
}

const tradutorAtual = () => {
  const idioma = idiomaAtual()
  let tradutor = tradutores.get(idioma)
  if (!tradutor) {
    tradutor = criaTradutor<Chave>(catalogos, idioma)
    tradutores.set(idioma, tradutor)
  }
  return tradutor
}

registraTradutor({
  t: (chave, parametros) => tradutorAtual().t(chave as Chave, parametros),
  plural: (chave, n, parametros) => tradutorAtual().plural(chave, n, parametros),
  idioma: idiomaAtual,
})

export const t = (chave: Chave, parametros?: Parametros) => tradutorAtual().t(chave, parametros)

export const tp = (chave: string, n: number, parametros?: Parametros) =>
  tradutorAtual().plural(chave, n, parametros)

export type { Chave }
