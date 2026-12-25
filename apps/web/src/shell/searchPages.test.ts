import { describe, expect, test } from 'bun:test'
import type { Key } from '../common/i18n'
import { meetings as meetingsEn } from '../common/i18n/catalogs/en/meetings'
import { shell as shellEn } from '../common/i18n/catalogs/en/shell'
import { meetings as meetingsPt } from '../common/i18n/catalogs/pt-BR/meetings'
import { shell as shellPt } from '../common/i18n/catalogs/pt-BR/shell'
import { matchPages, SEARCH_PAGES, SIDEBAR_PAGES } from './searchPages'

const reader = (catalog: Record<string, string>) => (key: Key) => catalog[key] ?? key
const languages = {
  'pt-BR': reader({ ...shellPt, ...meetingsPt }),
  en: reader({ ...shellEn, ...meetingsEn }),
}

describe('screen search', () => {
  for (const [language, t] of Object.entries(languages)) {
    test(`every sidebar item opens its screen by name (${language})`, () => {
      for (const item of SIDEBAR_PAGES)
        for (const typed of [t(item.name), t(item.label)]) {
          const found = matchPages(SEARCH_PAGES, typed, t)
          expect([typed, found.pages[0]?.route, found.direct]).toEqual([typed, item.route, true])
        }
    })
  }

  test('old names still find the new screen', () => {
    const route = (typed: string) => matchPages(SEARCH_PAGES, typed, languages['pt-BR']).pages[0]?.route
    expect(['Agentes', 'Tarefas', 'Arquivos'].map(route)).toEqual(['/equipe', '/trabalho', '/biblioteca'])
  })

  test('the previous name of Ajustes still finds it', () => {
    const t = languages['pt-BR']
    for (const typed of ['Configurações', 'configuracoes']) {
      const found = matchPages(SEARCH_PAGES, typed, t)
      expect([typed, found.pages[0]?.route, found.direct]).toEqual([typed, '/ajustes', true])
    }
    expect(matchPages(SEARCH_PAGES, 'Settings', languages.en).pages[0]?.route).toBe('/ajustes')
  })

  test('accents are optional and part of a word does not jump ahead', () => {
    const t = languages['pt-BR']
    expect(matchPages(SEARCH_PAGES, 'reunioes', t).pages[0]?.route).toBe('/reunioes')
    expect(matchPages(SEARCH_PAGES, 'reu', t).direct).toBe(false)
  })
})
