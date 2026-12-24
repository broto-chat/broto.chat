import { expect, test } from 'bun:test'
import { APP_CATEGORIES, APP_INDEX_LIMIT, APP_USAGE_LIMIT } from './apps'
import { APPS_CATALOG } from './appsCatalog'
import { createTranslator, registerTranslator } from './i18n'
import { typeCatalogs } from './texts'

test('every catalog app has a short one-line guide with no dash', () => {
  for (const a of APPS_CATALOG) {
    const { indice, uso } = a.guia
    expect({ app: a.id, indice: indice.trim().length > 0 }).toEqual({ app: a.id, indice: true })
    expect({ app: a.id, uso: uso.trim().length > 0 }).toEqual({ app: a.id, uso: true })
    expect({ app: a.id, tamanho: indice.length <= APP_INDEX_LIMIT }).toEqual({
      app: a.id,
      tamanho: true,
    })
    expect({ app: a.id, tamanho: uso.length <= APP_USAGE_LIMIT }).toEqual({ app: a.id, tamanho: true })
    expect({ app: a.id, linha: /[\r\n]/.test(indice) }).toEqual({ app: a.id, linha: false })
    expect({ app: a.id, travessao: /—/.test(indice + uso) }).toEqual({ app: a.id, travessao: false })
  }
})

test('no catalog address enables all tool groups', () => {
  for (const a of APPS_CATALOG) {
    for (const u of [a.url, ...(a.enderecos ?? []).map((e) => e.url)]) {
      expect({ app: a.id, url: u, tudo: /toolsets=all/i.test(u) }).toEqual({ app: a.id, url: u, tudo: false })
    }
  }
})

test('every catalog app points to https documentation', () => {
  for (const a of APPS_CATALOG)
    expect({ app: a.id, docs: a.docs.startsWith('https://') }).toEqual({ app: a.id, docs: true })
})

test('the catalog changes language with the screen', () => {
  const github = APPS_CATALOG.find((a) => a.id === 'github')
  expect(github?.descricao).toBe('Issues, pull requests, code and Actions of your repositories.')
  registerTranslator({ ...createTranslator<string>(typeCatalogs, 'pt-BR'), idioma: () => 'pt-BR' })
  try {
    expect(github?.descricao).toBe('Issues, pull requests, código e Actions dos seus repositórios.')
    expect(APP_CATEGORIES.find((c) => c.id === 'code')?.nome).toBe('Código')
    expect(APPS_CATALOG.find((a) => a.id === 'datadog')?.modosToken?.[0]?.rotulo).toBe('Token de acesso')
  } finally {
    registerTranslator({ ...createTranslator<string>(typeCatalogs, 'en'), idioma: () => 'en' })
  }
})
