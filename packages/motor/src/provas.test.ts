import { describe, expect, test } from 'bun:test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { leEstados, montaCaixa } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { ferramenta } from './ferramentas'

const pasta = pastaTemporaria('broto-provas-')
process.on('exit', () => rmSync(pasta, { recursive: true, force: true }))

function cena() {
  const db = new Banco()
  const p = db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const agente = db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    responsavelId: p.id,
  })
  const t = db.criaTarefa({ workspaceId: w.id, titulo: 'Arrastar cartões', agenteId: agente.id })
  const e = db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, tarefaId: t.id, pedido: 'x' })
  const partes: unknown[] = []
  const ctx = { db, agente, execucao: e, pasta, avisa: () => {}, partes, enfileira: () => {} }
  const anexa = (a: Record<string, unknown>) =>
    (ferramenta('anexar_prova') as NonNullable<ReturnType<typeof ferramenta>>).executa(ctx as never, a)
  return { db, t, anexa, partes, w }
}

describe('leEstados', () => {
  test('lê as transições e aponta a linha fora do formato', () => {
    expect(leEstados('Vazio -> Com itens: adicionar\nCom itens -> Vazio\n\nsolto')).toEqual({
      transicoes: [
        { de: 'Vazio', para: 'Com itens', acao: 'adicionar' },
        { de: 'Com itens', para: 'Vazio', acao: '' },
      ],
      erros: ['linha 4: use "origem -> destino: ação"'],
    })
  })
})

describe('anexar_prova', () => {
  test('print vira entrega e prova da tarefa, com a função do mapa', async () => {
    const { db, t, anexa, partes } = cena()
    mkdirSync(join(pasta, 'prova'), { recursive: true })
    writeFileSync(join(pasta, 'prova', 'quadro.png'), Buffer.from([137, 80, 78, 71]))
    const r = await anexa({
      titulo: 'Quadro com arrastar',
      caminho: 'prova/quadro.png',
      funcao: 'trabalho-tarefas',
    })
    expect(String(r)).toContain('1 proof(s)')
    const x = db.tarefa(t.id)
    expect(x?.provas).toHaveLength(1)
    expect(x?.provas[0]).toMatchObject({
      tipo: 'imagem',
      titulo: 'Quadro com arrastar',
      funcao: 'trabalho-tarefas',
    })
    expect(x?.provas[0]?.entregaId).toBeTruthy()
    expect(partes).toHaveLength(1)
  })

  test('estados e saída ficam como texto', async () => {
    const { db, t, anexa } = cena()
    await anexa({
      titulo: 'Fluxo do cartão',
      estados: 'A fazer -> Fazendo: arrastar\nFazendo -> Feito: arrastar',
    })
    await anexa({ titulo: 'Testes', saida: '12 pass\n0 fail' })
    const provas = db.tarefa(t.id)?.provas ?? []
    expect(provas.map((p) => p.tipo)).toEqual(['estados', 'saida'])
    expect(provas[0]?.texto).toBe('A fazer -> Fazendo: arrastar\nFazendo -> Feito: arrastar')
  })

  test('recusa o que não é prova', async () => {
    const { anexa } = cena()
    writeFileSync(join(pasta, 'nota.md'), '# x')
    await expect(anexa({ titulo: 'x', caminho: 'nota.md' })).rejects.toThrow('screenshot')
    await expect(anexa({ titulo: 'x', estados: 'A -> B' })).rejects.toThrow('two transitions')
    await expect(anexa({ titulo: 'x', saida: 'a', estados: 'A -> B\nB -> C' })).rejects.toThrow('only one')
  })

  test('a caixa diz quantas provas a revisão tem, ou que não tem', async () => {
    const { db, t, anexa, w } = cena()
    const em = (x: ReturnType<typeof db.tarefa>) =>
      montaCaixa({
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
    const revisao = db.atualizaTarefa(t.id, { estado: 'revisao' })
    expect(em(revisao)).toBe('Pronta para a sua revisão · sem provas')
    await anexa({ titulo: 'Testes', saida: 'ok' })
    expect(em(db.tarefa(t.id))).toBe('Pronta para a sua revisão · 1 prova')
    expect(w.id).toBeTruthy()
  })
})
