import { describe, expect, test } from 'bun:test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { buildInbox, readStates } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { tool } from './tools'

const folder = temporaryFolder('broto-provas-')
process.on('exit', () => rmSync(folder, { recursive: true, force: true }))

function scene() {
  const db = new Db()
  const p = db.createPerson('a@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const agent = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    responsavelId: p.id,
  })
  const t = db.createTask({ workspaceId: w.id, titulo: 'Arrastar cartões', agenteId: agent.id })
  const e = db.createRun({ workspaceId: w.id, agenteId: agent.id, tarefaId: t.id, pedido: 'x' })
  const parts: unknown[] = []
  const ctx = {
    db,
    agente: agent,
    execucao: e,
    pasta: folder,
    avisa: () => {},
    partes: parts,
    enfileira: () => {},
  }
  const attach = (a: Record<string, unknown>) =>
    (tool('anexar_prova') as NonNullable<ReturnType<typeof tool>>).executa(ctx as never, a)
  return { db, t, anexa: attach, partes: parts, w }
}

describe('readStates', () => {
  test('reads the transitions and points to the line outside the format', () => {
    expect(readStates('Vazio -> Com itens: adicionar\nCom itens -> Vazio\n\nsolto')).toEqual({
      transicoes: [
        { de: 'Vazio', para: 'Com itens', acao: 'adicionar' },
        { de: 'Com itens', para: 'Vazio', acao: '' },
      ],
      erros: ['line 4: use "from -> to: action"'],
    })
  })
})

describe('anexar_prova', () => {
  test('a screenshot becomes a delivery and task proof, with the map function', async () => {
    const { db, t, anexa, partes } = scene()
    mkdirSync(join(folder, 'prova'), { recursive: true })
    writeFileSync(join(folder, 'prova', 'quadro.png'), Buffer.from([137, 80, 78, 71]))
    const r = await anexa({
      titulo: 'Quadro com arrastar',
      caminho: 'prova/quadro.png',
      funcao: 'trabalho-tarefas',
    })
    expect(String(r)).toContain('1 proof(s)')
    const x = db.task(t.id)
    expect(x?.provas).toHaveLength(1)
    expect(x?.provas[0]).toMatchObject({
      tipo: 'imagem',
      titulo: 'Quadro com arrastar',
      funcao: 'trabalho-tarefas',
    })
    expect(x?.provas[0]?.entregaId).toBeTruthy()
    expect(partes).toHaveLength(1)
  })

  test('states and output stay as text', async () => {
    const { db, t, anexa } = scene()
    await anexa({
      titulo: 'Fluxo do cartão',
      estados: 'A fazer -> Fazendo: arrastar\nFazendo -> Feito: arrastar',
    })
    await anexa({ titulo: 'Testes', saida: '12 pass\n0 fail' })
    const proofs = db.task(t.id)?.provas ?? []
    expect(proofs.map((p) => p.tipo)).toEqual(['estados', 'saida'])
    expect(proofs[0]?.texto).toBe('A fazer -> Fazendo: arrastar\nFazendo -> Feito: arrastar')
  })

  test('refuses what is not proof', async () => {
    const { anexa } = scene()
    writeFileSync(join(folder, 'nota.md'), '# x')
    await expect(anexa({ titulo: 'x', caminho: 'nota.md' })).rejects.toThrow('screenshot')
    await expect(anexa({ titulo: 'x', estados: 'A -> B' })).rejects.toThrow('two transitions')
    await expect(anexa({ titulo: 'x', saida: 'a', estados: 'A -> B\nB -> C' })).rejects.toThrow('only one')
  })

  test('the inbox says how many proofs the review has, or that it has none', async () => {
    const { db, t, anexa, w } = scene()
    const inIn = (x: ReturnType<typeof db.task>) =>
      buildInbox({
        pessoa: { id: 'p', nome: 'Ana' },
        agentes: [],
        conversas: [],
        pessoas: [],
        aprovacoes: [],
        mensagens: [],
        execucoes: [],
        entregas: [],
        tarefas: [x as NonNullable<typeof x>],
        paginas: [],
        desde: 0,
      }).find((i) => i.tipo === 'revisao')?.texto
    const review = db.updateTask(t.id, { estado: 'review' })
    expect(inIn(review)).toBe('Ready for your review · no proofs')
    await anexa({ titulo: 'Testes', saida: 'ok' })
    expect(inIn(db.task(t.id))).toBe('Ready for your review · 1 proof')
    expect(w.id).toBeTruthy()
  })
})
