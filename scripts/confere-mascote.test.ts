import { describe, expect, test } from 'bun:test'
import { BROTO_COLORS, BROTO_EXPRESSIONS, BROTO_HATS } from '../packages/tipos/src/appearance'
import { comparaIds } from './confere-mascote'

const igual = {
  cores: [...BROTO_COLORS],
  chapeus: [...BROTO_HATS, 'gorro'],
  expressoes: [...BROTO_EXPRESSIONS],
}

describe('confere-mascote', () => {
  test('equal ids give no difference', () => {
    expect(comparaIds(igual)).toEqual([])
  })
  test('a color only the mascot has shows up as missing', () => {
    const r = comparaIds({ ...igual, cores: [...igual.cores, 'cor-nova'] })
    expect(r.some((x) => x.includes('missing in the app: cor-nova'))).toBe(true)
  })
  test('an id only the app has shows up as extra', () => {
    const r = comparaIds({ ...igual, expressoes: igual.expressoes.slice(1) })
    expect(r.some((x) => x.includes('in the app and not in the mascot'))).toBe(true)
  })
})
