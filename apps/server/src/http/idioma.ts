import {
  type Catalog,
  createTranslator,
  type Person,
  screenFirstLanguage,
  type WorkspaceLanguage,
} from '@broto/tipos'
import { z } from 'zod'
import { type Campos, Falha } from '../falha'
import { ptBR } from '../mensagens'
import { ErroDeCorpo, type ErroPedido } from './pedido'

const fonte: Catalog = new Proxy({} as Catalog, {
  get: (_, chave) => (typeof chave === 'string' ? chave : undefined),
})

const tradutores = new Map<WorkspaceLanguage, ReturnType<typeof createTranslator<string>>>()

const tradutorDe = (idioma: WorkspaceLanguage) => {
  const feito = tradutores.get(idioma)
  if (feito) return feito
  const novo = createTranslator<string>({ en: fonte, 'pt-BR': ptBR }, idioma)
  tradutores.set(idioma, novo)
  return novo
}

type ComPedido = {
  req: { header: (nome: string) => string | undefined }
  get: (...args: never[]) => unknown
}

export function idiomaDoPedido(c: ComPedido): WorkspaceLanguage {
  const pessoa = (c as unknown as { get: (chave: string) => unknown }).get('pessoa') as Person | undefined
  if (pessoa?.idioma) return idiomaDaPessoa(pessoa)
  const aceita = c.req.header('accept-language') ?? ''
  return screenFirstLanguage(aceita.split(',').map((p) => p.split(';')[0]?.trim() ?? ''))
}

export const idiomaDaPessoa = (pessoa: Person | null | undefined): WorkspaceLanguage =>
  screenFirstLanguage(pessoa?.idioma ? [pessoa.idioma] : [])

export function traduzNoIdioma(idioma: WorkspaceLanguage, texto: string, parametros?: Campos): string {
  const { t } = tradutorDe(idioma)
  if (!parametros) return t(texto)
  const traduzidos = Object.fromEntries(
    Object.entries(parametros).map(([nome, valor]) => [
      nome,
      valor instanceof Falha
        ? traduzNoIdioma(idioma, valor.chave, valor.parametros)
        : valor instanceof Error
          ? t(valor.message)
          : typeof valor === 'string'
            ? t(valor)
            : valor,
    ]),
  )
  return t(texto, traduzidos)
}

export const tr = (c: ComPedido, texto: string, parametros?: Campos) =>
  traduzNoIdioma(idiomaDoPedido(c), texto, parametros)

export const trErro = (c: ComPedido, erro: unknown) =>
  erro instanceof Falha
    ? tr(c, erro.chave, erro.parametros)
    : tr(c, erro instanceof Error ? erro.message : String(erro))

export function textoDoErro(c: ComPedido, erro: ErroPedido): string {
  if (!(erro instanceof ErroDeCorpo)) return tr(c, erro.chave, erro.parametros)
  const issues = erro.erroZod.issues.map((i) => ({ ...i, message: tr(c, i.message) }))
  return z.prettifyError(new z.ZodError(issues))
}
