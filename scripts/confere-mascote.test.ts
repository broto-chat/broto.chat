import { describe, expect, test } from 'bun:test'
import { CHAPEUS_BROTO, CORES_BROTO, EXPRESSOES_BROTO } from '../packages/tipos/src/aparencia'
import { comparaIds } from './confere-mascote'

const igual = {
  cores: [...CORES_BROTO],
  chapeus: [...CHAPEUS_BROTO, 'gorro'],
  expressoes: [...EXPRESSOES_BROTO],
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
