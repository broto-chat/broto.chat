import { describe, expect, test } from 'bun:test'
import {
  aceitaDeNovo,
  desfeitaDepoisDeTentar,
  maisNova,
  recusa,
  recusasValendo,
  valeInstalar,
} from './versoes'

describe('maisNova', () => {
  test('compares major, minor and patch', () => {
    expect(maisNova('0.3.0', '0.2.9')).toBe(true)
    expect(maisNova('v1.0.0', '0.9.9')).toBe(true)
    expect(maisNova('0.2.0', '0.2.0')).toBe(false)
    expect(maisNova('0.2.0-beta', '0.2.0')).toBe(false)
  })
})

describe('version rejected after rolling back (#686)', () => {
  test('the rolled-back version is not downloaded again the next night', () => {
    const recusadas = recusa([], '0.3.0')
    expect(valeInstalar('0.3.0', '0.2.0', recusadas)).toBe(false)
    expect(valeInstalar('v0.3.0', '0.2.0', recusadas)).toBe(false)
  })
  test('a version newer than the rejected one installs normally', () => {
    const recusadas = recusa([], 'v0.3.0')
    expect(valeInstalar('0.3.1', '0.2.0', recusadas)).toBe(true)
  })
  test('without a rejection, only a newer version installs', () => {
    expect(valeInstalar('0.3.0', '0.2.0', [])).toBe(true)
    expect(valeInstalar('0.2.0', '0.2.0', [])).toBe(false)
  })
  test('trying again removes the rejection', () => {
    const recusadas = aceitaDeNovo(recusa(['0.2.5'], '0.3.0'), 'v0.3.0')
    expect(recusadas).toEqual(['0.2.5'])
    expect(valeInstalar('0.3.0', '0.2.0', recusadas)).toBe(true)
  })
  test('does not repeat and keeps only the latest', () => {
    let r: string[] = []
    for (let i = 0; i < 15; i++) r = recusa(r, `0.${i}.0`)
    r = recusa(r, '0.14.0')
    expect(r.length).toBe(10)
    expect(r.at(-1)).toBe('0.14.0')
    expect(new Set(r).size).toBe(r.length)
  })
  test('old rejections go away once the app is past them', () => {
    expect(recusasValendo(['0.3.0', '0.5.0'], '0.4.0')).toEqual(['0.5.0'])
  })
})

describe('rollback notice when trying again (#686)', () => {
  const desfeita = { de: '0.3.0', para: '0.2.5', em: 1, avisada: true }

  test('goes away when the version tried again is the one that failed', () => {
    expect(desfeitaDepoisDeTentar(desfeita, 'v0.3.0')).toBeNull()
  })

  test('stays when the version tried is another one (including the one rolled back to)', () => {
    expect(desfeitaDepoisDeTentar(desfeita, '0.2.5')).toBe(desfeita)
    expect(desfeitaDepoisDeTentar(null, '0.3.0')).toBeNull()
  })
})
