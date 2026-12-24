import { describe, expect, test } from 'bun:test'
import { modelItems, TEAM_MODELS, type TeamModel, teamItems } from './teamModels'

const dev = TEAM_MODELS[0] as TeamModel
const department = { nome: 'Development', exists: false }

describe('team templates', () => {
  test('creates the department and only the chosen people', () => {
    const items = teamItems(dev, department, [{ modelo: 'Teo', nome: 'Davi', funcao: 'Desenvolvedor' }])
    expect(items.map((i) => i.tipo)).toEqual(['criar_setor', 'criar_agente'])
    expect(items[1]).toMatchObject({
      dados: { nome: 'Davi', funcao: 'Desenvolvedor', setorNome: 'Development', acessos: {} },
    })
  })

  test('joins a department that already exists', () => {
    const items = teamItems(dev, { ...department, exists: true }, [{ modelo: 'Bia', nome: 'Bia' }])
    expect(items.map((i) => i.tipo)).toEqual(['criar_agente'])
  })

  test('refuses nobody, strangers, repeated and bad names', () => {
    expect(() => teamItems(dev, department, [])).toThrow()
    expect(() => teamItems(dev, department, [{ modelo: 'Zé', nome: 'Zé' }])).toThrow()
    expect(() =>
      teamItems(dev, department, [
        { modelo: 'Teo', nome: 'Sol' },
        { modelo: 'Bia', nome: 'sol' },
      ]),
    ).toThrow()
    expect(() => teamItems(dev, department, [{ modelo: 'Teo', nome: 'QA 2' }])).toThrow()
  })

  test('the ready-made proposal leaves out who already exists', () => {
    const items = modelItems(dev, { setor: () => true, agente: (n) => n === 'Paula' })
    expect(items).toHaveLength(2)
  })
})
