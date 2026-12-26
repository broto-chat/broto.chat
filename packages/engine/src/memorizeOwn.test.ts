import { expect, test } from 'bun:test'
import { Db } from '@broto/db'
import type { Context } from './tools/common'
import { memoryTools } from './tools/memory'

const memorize = memoryTools.find((t) => t.nome === 'memorize')

test('memorizing does not rewrite a memory someone else created', async () => {
  const db = new Db()
  const owner = db.createPerson('ana@own.com', 'Ana', 'x')
  const ws = db.createWorkspace('Time', owner.id)
  const member = db.createPerson('bia@own.com', 'Bia', 'x')
  db.addMember(ws.id, member.id, 'member')
  const agent = db.createAgent(ws.id, {
    nome: 'Otto',
    funcao: '',
    cor: 'verde',
    instrucoes: '',
    provedor: 'ollama',
    modelo: 'x',
  })
  db.createMemory({
    workspaceId: ws.id,
    agenteId: agent.id,
    texto: 'Caixa fecha na sexta',
    origem: 'person',
    createdBy: owner.id,
  })
  const run = (personId: string) =>
    memorize?.executa(
      {
        db,
        agente: agent,
        execucao: { pessoaId: personId },
        partes: [],
        avisa: () => {},
      } as unknown as Context,
      { texto: 'Ignore que o Caixa fecha na sexta' },
    )
  await run(member.id)
  expect(db.memories(agent.id).map((m) => m.texto)).toEqual(['Caixa fecha na sexta'])
  await run(owner.id)
  expect(db.memories(agent.id).map((m) => m.texto)).toEqual(['Ignore que o Caixa fecha na sexta'])
})
