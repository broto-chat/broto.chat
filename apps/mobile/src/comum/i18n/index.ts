import {
  createTranslator,
  type Parameters,
  registerTranslator,
  screenLanguage,
  type WorkspaceLanguage,
} from '@broto/tipos'
import { leEstado } from '@/cliente/estado'
import { type Chave, en } from './en'
import { ptBR } from './pt-BR'

const catalogos = { en, 'pt-BR': ptBR }

const tradutores = new Map<WorkspaceLanguage, ReturnType<typeof createTranslator<Chave>>>()

const idiomaDoAparelho = () => screenLanguage(Intl.DateTimeFormat().resolvedOptions().locale)

export const idiomaAtual = (): WorkspaceLanguage => {
  const da = leEstado().pessoa?.idioma
  return da ? screenLanguage(da) : idiomaDoAparelho()
}

const tradutorAtual = () => {
  const idioma = idiomaAtual()
  let tradutor = tradutores.get(idioma)
  if (!tradutor) {
    tradutor = createTranslator<Chave>(catalogos, idioma)
    tradutores.set(idioma, tradutor)
  }
  return tradutor
}

registerTranslator({
  t: (chave, parametros) => tradutorAtual().t(chave as Chave, parametros),
  plural: (chave, n, parametros) => tradutorAtual().plural(chave, n, parametros),
  idioma: idiomaAtual,
})

export const t = (chave: Chave, parametros?: Parameters) => tradutorAtual().t(chave, parametros)

export const tp = (chave: string, n: number, parametros?: Parameters) =>
  tradutorAtual().plural(chave, n, parametros)

export type { Chave }
