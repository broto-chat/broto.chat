import { describe, expect, test } from 'bun:test'
import { inLanguage, type WorkspaceLanguage } from '@broto/types'
import { coreTranslator } from './catalogs/core'
import { GROUPS } from './tools/index'

/** Titles that are only what the model or the person wrote: there is nothing to translate. */
const OWN_WORDS = new Set(['chamar_agente', 'consultar_colega', 'chamar_api'])

const title = (name: string, language: WorkspaceLanguage) => {
  const tool = GROUPS.flat().find((f) => f.nome === name)
  return inLanguage(language, () => tool?.titulo({}, coreTranslator(language).t) ?? '')
}

describe('action titles follow the language of the person', () => {
  const names = GROUPS.flat().map((f) => f.nome)

  test('every action with words of its own says them in Portuguese and in English', () => {
    const same = names.filter((n) => {
      const en = title(n, 'en')
      return en !== '' && en === title(n, 'pt-BR') && !OWN_WORDS.has(n)
    })
    expect(same).toEqual([])
  })

  test('the examples of the report', () => {
    expect(title('listar_arquivos', 'pt-BR')).toBe('Listar a pasta')
    expect(title('listar_arquivos', 'en')).toBe('List the folder')
  })
})
