import { describe, expect, test } from 'bun:test'
import { TEAM_MODELS, type TeamModel } from '@broto/types'
import { enter, modelLines, nameError, timeCompleto } from './modelTeam'

const dev = TEAM_MODELS[0] as TeamModel
const using = (i: number, name: string) => modelLines(dev).map((l, j) => (i === j ? { ...l, nome: name } : l))

describe('team from template on screen', () => {
  test('starts with everyone on and no errors', () => {
    const lines = modelLines(dev)
    expect(lines.map((_, i) => nameError(lines, i, []))).toEqual([null, null, null])
  })

  test('whoever already exists is left out', () => {
    const [paula, teo] = modelLines(dev)
    expect(paula && enter(paula, ['paula'])).toBe(false)
    expect(teo && enter(teo, ['paula'])).toBe(true)
  })

  test('refuses empty, taken, repeated and job title names', () => {
    expect(nameError(using(0, ' '), 0, [])).toBe('empty')
    expect(nameError(using(0, 'Sol'), 0, ['sol'])).toBe('taken')
    expect(nameError(using(0, 'teo'), 0, [])).toBe('taken')
    expect(nameError(using(0, 'Agent 2'), 0, [])).toBe('invalid')
  })

  test('is complete only when every member exists', () => {
    expect(timeCompleto(dev, ['Paula', 'Teo'])).toBe(false)
    expect(timeCompleto(dev, ['paula', 'teo', 'bia'])).toBe(true)
  })
})
