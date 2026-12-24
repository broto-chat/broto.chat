import { expect, test } from 'bun:test'
import { englishChangeData, englishManagementItem } from './englishManagement'
import type { ManagementItem } from './management'

const item = (value: object) => englishManagementItem(value as ManagementItem) as unknown

test('a saved change comes out with the values of today', () => {
  expect(
    englishChangeData('agente', { esforco: 'medio', modelo: 'padrão', politicaTroca: 'nunca', nome: 'alto' }),
  ).toEqual({ esforco: 'medium', modelo: 'default', politicaTroca: 'never', nome: 'alto' })
  expect(englishChangeData('rotina', { quando: 'uma vez' })).toEqual({ quando: 'once' })
  expect(englishChangeData('pessoa', { cargo: 'membro' })).toEqual({ cargo: 'member' })
  expect(englishChangeData('convite', { cargo: 'membro' })).toEqual({ cargo: 'member' })
  expect(englishChangeData('maquina', { tipo: 'nuvem' })).toEqual({ tipo: 'cloud' })
})

test('what is not an old value stays as it was', () => {
  const role = { cargo: { nome: 'membro', permissoes: [] }, membros: ['p1'] }
  expect(englishChangeData('cargo', role)).toEqual(role)
  const channel = { entram: ['@agente', 'pessoa'], nome: 'canal' }
  expect(englishChangeData('canal', channel)).toEqual(channel)
  const today = { esforco: 'high', modelo: 'default' }
  expect(englishChangeData('agente', today)).toEqual(today)
  expect(englishChangeData('pessoa', { cargos: ['dono'] })).toEqual({ cargos: ['dono'] })
})

test('a saved proposal item comes out with the values of today', () => {
  expect(item({ tipo: 'alterar_agente', agenteId: 'a', dados: { esforco: 'alto' } })).toEqual({
    tipo: 'alterar_agente',
    agenteId: 'a',
    dados: { esforco: 'high' },
  })
  expect(item({ tipo: 'alterar_pessoa', pessoaId: 'p', alvo: 'Ana', dados: { cargo: 'membro' } })).toEqual({
    tipo: 'alterar_pessoa',
    pessoaId: 'p',
    alvo: 'Ana',
    dados: { cargo: 'member' },
  })
  expect(
    item({
      tipo: 'criar_canal',
      dados: { nome: 'pessoa', entram: [{ tipo: 'pessoa', id: 'p' }], saem: [{ tipo: 'agente', id: 'a' }] },
    }),
  ).toEqual({
    tipo: 'criar_canal',
    dados: { nome: 'pessoa', entram: [{ tipo: 'person', id: 'p' }], saem: [{ tipo: 'agent', id: 'a' }] },
  })
})

test('an item without data and an item already in English go through untouched', () => {
  const gone = { tipo: 'apagar_canal', conversaId: 'c', alvo: 'geral' }
  expect(item(gone)).toEqual(gone)
  const today = { tipo: 'alterar_canal', conversaId: 'c', alvo: 'x', dados: { nome: 'y' } }
  expect(item(today)).toEqual(today)
})
