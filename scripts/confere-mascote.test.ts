import { describe, expect, test } from 'bun:test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { BROTO_COLORS, BROTO_EXPRESSIONS, BROTO_HATS } from '../packages/types/src/appearance'
import { mapGestures } from '../packages/types/src/livingBroto'
import { temporaryFolder } from '../packages/types/src/temporary'
import { comparaIds, lerIdsMascote } from './confere-mascote'

const igual = {
  cores: [...BROTO_COLORS],
  chapeus: [...BROTO_HATS, 'gorro'],
  expressoes: [...BROTO_EXPRESSIONS],
  gestos: [...mapGestures(), 'pulinho'],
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
  test('a map gesture gone from the mascot catalog shows up as extra', () => {
    const r = comparaIds({ ...igual, gestos: igual.gestos.filter((g) => g !== 'cochila') })
    expect(r.some((x) => x.includes('living Broto gestures') && x.includes('cochila'))).toBe(true)
  })
  test('reads the gestures from the engine catalog', () => {
    const pasta = temporaryFolder('mascote-')
    try {
      mkdirSync(join(pasta, 'public/broto'), { recursive: true })
      mkdirSync(join(pasta, 'src/motor'), { recursive: true })
      writeFileSync(join(pasta, 'public/broto/tokens.json'), JSON.stringify({ cores: [], expressoes: [] }))
      writeFileSync(join(pasta, 'src/motor/acessorios.ts'), "type AccessoryId = 'nenhum'\n")
      writeFileSync(
        join(pasta, 'src/motor/reacoes.ts'),
        "const GRUPOS = [\n  { id: 'corpo' },\n]\nexport const REACOES = [\n  {\n    id: 'cochila',\n  },\n  {\n    id: 'murcha',\n  },\n]\n",
      )
      expect(lerIdsMascote(pasta).gestos).toEqual(['cochila', 'murcha'])
    } finally {
      rmSync(pasta, { recursive: true, force: true })
    }
  })
})
