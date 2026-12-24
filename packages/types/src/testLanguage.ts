import { afterAll, beforeAll } from 'bun:test'
import { createTranslator, DEFAULT_LANGUAGE, registerTranslator } from './i18n'
import { typeCatalogs } from './texts'

const register = (language: 'en' | 'pt-BR') => {
  const t = createTranslator<string>(typeCatalogs, language)
  registerTranslator({ t: t.t, plural: t.plural, idioma: () => language })
}

export function useLanguageInTests(language: 'en' | 'pt-BR') {
  beforeAll(() => register(language))
  afterAll(() => register(DEFAULT_LANGUAGE as 'en'))
}
