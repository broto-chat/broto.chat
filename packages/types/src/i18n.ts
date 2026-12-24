import { typeCatalogs } from './texts'
import type { WorkspaceLanguage } from './workspace'

export const DEFAULT_LANGUAGE: WorkspaceLanguage = 'en'

export const SCREEN_LANGUAGES: readonly WorkspaceLanguage[] = ['en', 'pt-BR']

export type Parameters = Record<string, string | number>

export type Catalog<K extends string = string> = Readonly<Record<K, string>>

export function screenLanguage(request: string | null | undefined): WorkspaceLanguage {
  const p = (request ?? '').toLowerCase()
  if (p === 'pt' || p.startsWith('pt-')) return 'pt-BR'
  if (p === 'en' || p.startsWith('en-')) return 'en'
  return DEFAULT_LANGUAGE
}

export function screenFirstLanguage(requests: readonly string[]): WorkspaceLanguage {
  for (const p of requests) {
    const l = p.toLowerCase()
    if (l === 'pt' || l.startsWith('pt-') || l === 'en' || l.startsWith('en-')) return screenLanguage(l)
  }
  return DEFAULT_LANGUAGE
}

export function fill(text: string, parameters?: Parameters): string {
  if (!parameters) return text
  return text.replace(/\{(\w+)\}/g, (integer, name: string) =>
    name in parameters ? String(parameters[name]) : integer,
  )
}

export function createTranslator<K extends string>(
  catalogs: Record<'en' | 'pt-BR', Catalog<K>>,
  language: WorkspaceLanguage,
) {
  const catalog = language === 'pt-BR' ? catalogs['pt-BR'] : catalogs.en
  const rules = new Intl.PluralRules(language)
  const text = (key: K, parameters?: Parameters) => fill(catalog[key] ?? catalogs.en[key], parameters)
  const plural = (key: string, n: number, parameters?: Parameters) => {
    const all = catalog as Record<string, string | undefined>
    const base = catalogs.en as Record<string, string | undefined>
    const shape = `${key}.${n === 0 ? 'other' : rules.select(n)}`
    const finding = all[shape] ?? all[`${key}.other`] ?? base[shape] ?? base[`${key}.other`] ?? key
    return fill(finding, { n, ...parameters })
  }
  return { t: text, plural }
}

export interface Translator {
  t: (key: string, parameters?: Parameters) => string
  plural: (key: string, n: number, parameters?: Parameters) => string
  idioma: () => WorkspaceLanguage
}

let active: Translator | null = null

export const registerTranslator = (translator: Translator) => {
  active = translator
}

const defaultValue = createTranslator<string>(typeCatalogs, DEFAULT_LANGUAGE)

export const translate = (key: string, parameters?: Parameters) =>
  active ? active.t(key, parameters) : defaultValue.t(key, parameters)

export const translatePlural = (key: string, n: number, parameters?: Parameters) =>
  active ? active.plural(key, n, parameters) : defaultValue.plural(key, n, parameters)

export function inLanguage<T>(language: WorkspaceLanguage, build: () => T): T {
  const before = active
  active = { ...createTranslator<string>(typeCatalogs, language), idioma: () => language }
  try {
    return build()
  } finally {
    active = before
  }
}

export const screenLocale = (): WorkspaceLanguage => active?.idioma() ?? 'en'
