import {
  type Catalog,
  createTranslator,
  type Person,
  screenFirstLanguage,
  type WorkspaceLanguage,
} from '@broto/types'
import { z } from 'zod'
import { Failure, type Fields } from '../failure'
import { ptBR } from '../messages'
import { BodyError, type RequestError } from './request'

const source: Catalog = new Proxy({} as Catalog, {
  get: (_, key) => (typeof key === 'string' ? key : undefined),
})

const translators = new Map<WorkspaceLanguage, ReturnType<typeof createTranslator<string>>>()

const translatorOf = (language: WorkspaceLanguage) => {
  const done = translators.get(language)
  if (done) return done
  const fresh = createTranslator<string>({ en: source, 'pt-BR': ptBR }, language)
  translators.set(language, fresh)
  return fresh
}

type WithRequest = {
  req: { header: (name: string) => string | undefined }
  get: (...args: never[]) => unknown
}

export function requestLanguage(c: WithRequest): WorkspaceLanguage {
  const person = (c as unknown as { get: (key: string) => unknown }).get('pessoa') as Person | undefined
  if (person?.idioma) return personLanguage(person)
  const accept = c.req.header('accept-language') ?? ''
  return screenFirstLanguage(accept.split(',').map((p) => p.split(';')[0]?.trim() ?? ''))
}

export const personLanguage = (person: Person | null | undefined): WorkspaceLanguage =>
  screenFirstLanguage(person?.idioma ? [person.idioma] : [])

export function translateInLanguage(language: WorkspaceLanguage, text: string, parameters?: Fields): string {
  const { t } = translatorOf(language)
  if (!parameters) return t(text)
  const translated = Object.fromEntries(
    Object.entries(parameters).map(([name, value]) => [
      name,
      value instanceof Failure
        ? translateInLanguage(language, value.chave, value.parametros)
        : value instanceof Error
          ? t(value.message)
          : typeof value === 'string'
            ? t(value)
            : value,
    ]),
  )
  return t(text, translated)
}

export const tr = (c: WithRequest, text: string, parameters?: Fields) =>
  translateInLanguage(requestLanguage(c), text, parameters)

export const trError = (c: WithRequest, error: unknown) =>
  error instanceof Failure
    ? tr(c, error.chave, error.parametros)
    : tr(c, error instanceof Error ? error.message : String(error))

export function errorText(c: WithRequest, error: RequestError): string {
  if (!(error instanceof BodyError)) return tr(c, error.chave, error.parametros)
  const issues = error.erroZod.issues.map((i) => ({ ...i, message: tr(c, i.message) }))
  return z.prettifyError(new z.ZodError(issues))
}
