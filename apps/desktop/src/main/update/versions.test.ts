import { describe, expect, test } from 'bun:test'
import {
  acceptAgain,
  adjustUpdate,
  chooseRelease,
  newer,
  reject,
  rejectValid,
  safeVersion,
  undoneAfterTrying,
  validInstall,
} from './versions'

describe('maisNova', () => {
  test('compares major, minor and patch', () => {
    expect(newer('0.3.0', '0.2.9')).toBe(true)
    expect(newer('v1.0.0', '0.9.9')).toBe(true)
    expect(newer('0.2.0', '0.2.0')).toBe(false)
    expect(newer('0.2.0-beta', '0.2.0')).toBe(false)
  })
})

describe('version rejected after rolling back (#686)', () => {
  test('the rolled-back version is not downloaded again the next night', () => {
    const declined = reject([], '0.3.0')
    expect(validInstall('0.3.0', '0.2.0', declined)).toBe(false)
    expect(validInstall('v0.3.0', '0.2.0', declined)).toBe(false)
  })
  test('a version newer than the rejected one installs normally', () => {
    const declined = reject([], 'v0.3.0')
    expect(validInstall('0.3.1', '0.2.0', declined)).toBe(true)
  })
  test('without a rejection, only a newer version installs', () => {
    expect(validInstall('0.3.0', '0.2.0', [])).toBe(true)
    expect(validInstall('0.2.0', '0.2.0', [])).toBe(false)
  })
  test('trying again removes the rejection', () => {
    const declined = acceptAgain(reject(['0.2.5'], '0.3.0'), 'v0.3.0')
    expect(declined).toEqual(['0.2.5'])
    expect(validInstall('0.3.0', '0.2.0', declined)).toBe(true)
  })
  test('does not repeat and keeps only the latest', () => {
    let r: string[] = []
    for (let i = 0; i < 15; i++) r = reject(r, `0.${i}.0`)
    r = reject(r, '0.14.0')
    expect(r.length).toBe(10)
    expect(r.at(-1)).toBe('0.14.0')
    expect(new Set(r).size).toBe(r.length)
  })
  test('old rejections go away once the app is past them', () => {
    expect(rejectValid(['0.3.0', '0.5.0'], '0.4.0')).toEqual(['0.5.0'])
  })
})

describe('rollback notice when trying again (#686)', () => {
  const undone = { de: '0.3.0', para: '0.2.5', em: 1, avisada: true }

  test('goes away when the version tried again is the one that failed', () => {
    expect(undoneAfterTrying(undone, 'v0.3.0')).toBeNull()
  })

  test('stays when the version tried is another one (including the one rolled back to)', () => {
    expect(undoneAfterTrying(undone, '0.2.5')).toBe(undone)
    expect(undoneAfterTrying(null, '0.3.0')).toBeNull()
  })
})

describe('canal beta', () => {
  const list = [
    { tag_name: 'v0.3.0-beta.2', prerelease: true },
    { tag_name: 'v0.3.0-beta.1', prerelease: true },
    { tag_name: 'v0.2.9', prerelease: false },
    { tag_name: 'v0.4.0', draft: true },
  ]
  test('stable ignores pre-release and draft', () => {
    expect(chooseRelease(list, 'estavel')?.tag_name).toBe('v0.2.9')
  })
  test('beta picks the highest version, without drafts', () => {
    expect(chooseRelease(list, 'beta')?.tag_name).toBe('v0.3.0-beta.2')
  })
  test('when stable catches up with beta, stable wins', () => {
    const l = [{ tag_name: 'v0.3.0-beta.2', prerelease: true }, { tag_name: 'v0.3.0' }]
    expect(chooseRelease(l, 'beta')?.tag_name).toBe('v0.3.0')
  })
  test('installed beta does not "update" to itself and stable is newer', () => {
    expect(validInstall('0.3.0-beta.2', '0.3.0-beta.1', [])).toBe(true)
    expect(validInstall('0.3.0-beta.1', '0.3.0-beta.1', [])).toBe(false)
    expect(validInstall('0.3.0', '0.3.0-beta.1', [])).toBe(true)
    expect(validInstall('0.3.0-beta.1', '0.3.0', [])).toBe(false)
  })
  test('malformed tag is not accepted', () => {
    expect(chooseRelease([{ tag_name: 'nightly' }], 'beta')).toBeNull()
  })
})

describe('ajustaAtualizacao', () => {
  const base = {
    automatica: true,
    canal: 'estavel' as const,
    ultimaVerificacao: null,
    disponivel: '0.3.0',
    recusadas: [],
    desfeita: null,
  }
  test('switching channel clears the ready version', () => {
    const r = adjustUpdate(base, { canal: 'beta' })
    expect(r.canal).toBe('beta')
    expect(r.disponivel).toBeNull()
  })
  test('same channel or invalid channel keeps everything', () => {
    expect(adjustUpdate(base, { canal: 'estavel' }).disponivel).toBe('0.3.0')
    expect(adjustUpdate(base, { canal: 'nightly' as never }).canal).toBe('estavel')
  })
  test('turns automatic on and off', () => {
    expect(adjustUpdate(base, { automatica: false }).automatica).toBe(false)
  })
})

describe('versaoSegura', () => {
  test('accepts semver and rejects anything that changes the command line', () => {
    expect(safeVersion('0.3.0')).toBe('0.3.0')
    expect(safeVersion('0.3.0-beta.2')).toBe('0.3.0-beta.2')
    for (const bad of ['0.3.0 & calc', '../0.3.0', '0.3.0"', 'v0.3.0', '']) {
      expect(() => safeVersion(bad)).toThrow()
    }
  })
})
