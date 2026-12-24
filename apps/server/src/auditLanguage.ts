import { type BrotoEvent, typeCatalogs, type WorkspaceLanguage } from '@broto/types'
import { audit } from './messages/pt-BR/audit'

type Words = Record<string, string>

const catalogs = typeCatalogs as unknown as Record<'en' | 'pt-BR', Words>

const keysWith = (prefix: string) => Object.keys(catalogs.en).filter((k) => k.startsWith(prefix))

const pairsOfKeys = (keys: string[]): [string, string][] =>
  keys.map((k) => [catalogs.en[k] ?? k, catalogs['pt-BR'][k] ?? k])

const TEMPLATES: Record<string, [string, string][]> = Object.fromEntries(
  Object.entries(audit).map(([type, texts]) => [type, Object.entries(texts)]),
)
TEMPLATES['gestao.'] = [
  ...(TEMPLATES['gestao.'] ?? []),
  ...pairsOfKeys([...keysWith('mgmt.item.'), ...keysWith('mgmt.summary.')]),
]

const literalSize = (text: string) => text.replace(/\{\w+\}/g, '').length

for (const list of Object.values(TEMPLATES)) list.sort((a, b) => literalSize(b[0]) - literalSize(a[0]))

const patterns = new Map<string, { regex: RegExp; names: string[] }>()

function patternOf(template: string) {
  const done = patterns.get(template)
  if (done) return done
  const names: string[] = []
  const source = template
    .split(/\{(\w+)\}/)
    .map((piece, i) => {
      if (i % 2 === 0) return piece.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')
      names.push(piece)
      return '([\\s\\S]*?)'
    })
    .join('')
  const fresh = { regex: new RegExp(`^${source}$`), names }
  patterns.set(template, fresh)
  return fresh
}

function fieldNames(list: string, language: WorkspaceLanguage): string {
  const target = catalogs[language === 'pt-BR' ? 'pt-BR' : 'en']
  const keys = keysWith('mgmt.field.')
  return list
    .split(', ')
    .map((word) => {
      const key =
        keys.find((k) => k === `mgmt.field.${word}`) ??
        keys.find((k) => catalogs.en[k] === word || catalogs['pt-BR'][k] === word)
      return key ? (target[key] ?? word) : word
    })
    .join(', ')
}

export function summaryInLanguage(language: WorkspaceLanguage, type: string, summary: string): string {
  const portuguese = language === 'pt-BR'
  for (const [prefix, list] of Object.entries(TEMPLATES)) {
    if (!type.startsWith(prefix)) continue
    for (const [english, translated] of list) {
      const sources = portuguese ? [english] : [translated, english]
      const match = sources.map(patternOf).find(({ regex }) => regex.test(summary))
      const found = match?.regex.exec(summary)
      if (!match || !found) continue
      const { names } = match
      const values = new Map(names.map((name, i) => [name, found[i + 1] ?? '']))
      return (portuguese ? translated : english).replace(/\{(\w+)\}/g, (_, name: string) => {
        const value = values.get(name) ?? ''
        if (name === 'fields') return fieldNames(value, language)
        if (name !== 'list') return value
        return value
          .split(', ')
          .map((part) => summaryInLanguage(language, type, part))
          .join(', ')
      })
    }
  }
  return summary
}

export const eventsInLanguage = (language: WorkspaceLanguage, events: BrotoEvent[]): BrotoEvent[] =>
  events.map((e) => ({ ...e, resumo: summaryInLanguage(language, e.tipo, e.resumo) }))
