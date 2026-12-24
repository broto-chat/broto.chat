import { describe, expect, test } from 'bun:test'
import { TEAM_MODELS, type TeamModel } from '@broto/types'
import { entra, erroDoNome, linhasDoModelo, timeCompleto } from './timeModelo'

const dev = TEAM_MODELS[0] as TeamModel
const com = (i: number, nome: string) => linhasDoModelo(dev).map((l, j) => (i === j ? { ...l, nome } : l))

describe('team from template on screen', () => {
  test('starts with everyone on and no errors', () => {
    const linhas = linhasDoModelo(dev)
    expect(linhas.map((_, i) => erroDoNome(linhas, i, []))).toEqual([null, null, null])
  })

  test('whoever already exists is left out', () => {
    const [paula, teo] = linhasDoModelo(dev)
    expect(paula && entra(paula, ['paula'])).toBe(false)
    expect(teo && entra(teo, ['paula'])).toBe(true)
  })

  test('refuses empty, taken, repeated and job title names', () => {
    expect(erroDoNome(com(0, ' '), 0, [])).toBe('empty')
    expect(erroDoNome(com(0, 'Sol'), 0, ['sol'])).toBe('taken')
    expect(erroDoNome(com(0, 'teo'), 0, [])).toBe('taken')
    expect(erroDoNome(com(0, 'Agent 2'), 0, [])).toBe('invalid')
  })

  test('is complete only when every member exists', () => {
    expect(timeCompleto(dev, ['Paula', 'Teo'])).toBe(false)
    expect(timeCompleto(dev, ['paula', 'teo', 'bia'])).toBe(true)
  })
})
