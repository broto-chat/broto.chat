import { afterAll, expect, test } from 'bun:test'
import { Db } from '@broto/db'
import { checkItem, teachesManager } from './management/check'
import type { Context } from './tools/common'
import { memoryTools } from './tools/memory'
import { resultTools } from './tools/result'

const db = new Db()
const owner = db.createPerson('rita@teach.com', 'Rita', 'x')
const member = db.createPerson('bia@teach.com', 'Bia', 'x')
const ws = db.createWorkspace('Time', owner.id)
db.addMember(ws.id, member.id, 'member')
const agent = (name: string, accesses: Record<string, 'escrever' | 'nenhum'>) =>
  db.createAgent(ws.id, {
    nome: name,
    funcao: '',
    cor: 'ouro',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: accesses,
    responsavelId: owner.id,
  })
const managing = agent('Gil', { gestao: 'escrever' })
const plain = agent('Nina', { gestao: 'nenhum' })
afterAll(() => db.close())

const run = (tools: typeof memoryTools, name: string, who: typeof managing, personId: string, args: object) =>
  tools
    .find((t) => t.nome === name)!
    .executa(
      {
        db,
        agente: who,
        execucao: { pessoaId: personId, conversaId: null, tarefaId: null },
        avisa: () => {},
        partes: [],
      } as unknown as Context,
      args as Record<string, unknown>,
    )

const skill = (name: string) => ({ nome: name, titulo: name, instrucao: 'passos' })

test('a member does not change what a managing agent reads or runs through its tools', async () => {
  const note = { texto: 'relatorio em tabela' }
  await expect(run(memoryTools, 'memorizar', managing, member.id, note)).rejects.toThrow('team settings')
  await expect(
    run(resultTools, 'agendar_retorno', managing, member.id, { em_minutos: 5, motivo: 'ver' }),
  ).rejects.toThrow('team settings')
  await run(memoryTools, 'salvar_habilidade', plain, member.id, skill('fechar'))
  expect(db.skillByName(ws.id, 'fechar')).toBeNull()
  expect(db.skillByName(ws.id, 'fechar', true)?.estado).toBe('proposed')
  expect(db.memories(managing.id)).toEqual([])
  expect(db.routines(ws.id)).toEqual([])
})

test('the owner keeps teaching the managing agent', async () => {
  await run(memoryTools, 'memorizar', managing, owner.id, { texto: 'nota' })
  await run(memoryTools, 'salvar_habilidade', managing, owner.id, skill('abrir'))
  expect(db.memories(managing.id)).toHaveLength(1)
  expect(db.skillByName(ws.id, 'abrir')).not.toBeNull()
  await expect(run(memoryTools, 'salvar_habilidade', plain, member.id, skill('abrir'))).rejects.toThrow(
    'team settings',
  )
})

test('a routine for a managing agent proposed in conversation needs the team settings', () => {
  const item = {
    tipo: 'criar_rotina' as const,
    agenteId: managing.id,
    dados: { nome: 'Manhã', quando: '0 9 * * *', instrucao: 'x' },
  }
  expect(() => checkItem(db, ws, item, member.id)).toThrow()
  expect(() => checkItem(db, ws, item, owner.id)).not.toThrow()
  expect(teachesManager(db, ws, plain.id)).toBe(false)
  expect(teachesManager(db, ws, null)).toBe(true)
})

test('a return asked by a member runs in their name', async () => {
  await run(resultTools, 'agendar_retorno', plain, member.id, { em_minutos: 5, motivo: 'do membro' })
  await run(resultTools, 'agendar_retorno', plain, owner.id, { em_minutos: 5, motivo: 'do dono' })
  const limit = (name: string) => db.routines(ws.id).find((r) => r.nome.endsWith(name))?.limitedTo
  expect(limit('do membro')).toBe(member.id)
  expect(limit('do dono')).toBeUndefined()
})
