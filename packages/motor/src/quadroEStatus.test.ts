import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { tarefaVisivel } from './ferramentas/tarefas'
import type { Chamada, Pedido, Provedor, Resposta } from './historico'
import { Motor } from './motor'
import { ehStatusSemNovidade } from './status'

// O time do próprio broto.chat em 16/12/2026: a PM não tinha como ler o quadro e fez a triagem sem
// conferir, e os retornos repetiam "continua parado" a cada 10 ou 20 minutos.

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

function roteiro(respostas: ((p: Pedido) => Resposta)[]): Provedor & { pedidos: Pedido[] } {
  const pedidos: Pedido[] = []
  return {
    pedidos,
    async responde(p) {
      pedidos.push({ ...p, turnos: structuredClone(p.turnos) })
      const r = respostas[Math.min(pedidos.length - 1, respostas.length - 1)]
      return r ? r(p) : { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
}
const fala = (texto: string) => () => ({ texto, chamadas: [], uso: { entrada: 1, saida: 1 } })
const chama = (nome: string, argumentos: Record<string, unknown>) => (): Resposta => ({
  texto: '',
  chamadas: [{ id: `c${Math.random().toString(36).slice(2, 7)}`, nome, argumentos } as Chamada],
  uso: { entrada: 1, saida: 1 },
})

function cena(provedor: Provedor) {
  const dataDir = pastaTemporaria('broto-quadro-')
  pastas.push(dataDir)
  const db = new Banco()
  const p = db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const motor = new Motor({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => provedor,
    juntaMs: 0,
  })
  const novo = (nome: string, tarefas: 'ler' | 'escrever' = 'ler') =>
    db.criaAgente(w.id, {
      nome,
      funcao: 'PM',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'claude-code',
      modelo: 'padrão',
      acessos: { tarefas },
      responsavelId: p.id,
    })
  const agente = novo('Paula')
  const conversa = motor.direta(w.id, p.id, agente)
  return { db, p, w, motor, agente, conversa, novo }
}

/** O que as ferramentas devolveram ao agente, em texto. */
const resultados = (prov: { pedidos: Pedido[] }) => JSON.stringify(prov.pedidos.at(-1)?.turnos)

describe('ler o quadro de tarefas', () => {
  test('who sees what: without an owner, their own and those of the same department; the main one sees everything', () => {
    const setor = (id: string) => ({ lia: 'produto', bruno: 'engenharia', caio: null })[id]
    const paula = { id: 'paula', setorId: 'produto' }
    expect(tarefaVisivel({ agenteId: null }, paula, setor, null)).toBe(true)
    expect(tarefaVisivel({ agenteId: 'paula' }, paula, setor, null)).toBe(true)
    expect(tarefaVisivel({ agenteId: 'lia' }, paula, setor, null)).toBe(true)
    expect(tarefaVisivel({ agenteId: 'caio' }, paula, setor, null)).toBe(true)
    expect(tarefaVisivel({ agenteId: 'bruno' }, paula, setor, null)).toBe(false)
    expect(tarefaVisivel({ agenteId: 'bruno' }, paula, setor, 'paula')).toBe(true)
    // sem setor, não vê o que é de um setor
    expect(tarefaVisivel({ agenteId: 'lia' }, { id: 'x', setorId: null }, setor, null)).toBe(false)
  })

  test('the PM lists the board with owner and state, filters and reads a whole task', async () => {
    const prov = roteiro([
      chama('ver_quadro', {}),
      chama('ver_quadro', { dono: 'ninguém' }),
      chama('ler_tarefa', { numero: 1 }),
      fala('conferi'),
    ])
    const { db, w, p, motor, agente, conversa, novo } = cena(prov)
    const bruno = novo('Bruno', 'escrever')
    const t1 = db.criaTarefa({
      workspaceId: w.id,
      titulo: 'Agente lê o quadro',
      descricao: 'listar e ler pelo número, só leitura',
      agenteId: bruno.id,
      criadaPor: p.id,
      prioridade: 'high',
    })
    db.atualizaTarefa(t1.id, {
      estado: 'doing',
      plano: [
        { id: '1', texto: 'ferramenta de listar', feito: true, verificacao: 'teste passa' },
        { id: '2', texto: 'ferramenta de ler', feito: false, verificacao: '' },
      ],
    })
    db.comentaTarefa(t1.id, { autorTipo: 'pessoa', autorId: p.id, texto: 'revisão passa pelo Téo' })
    db.criaTarefa({ workspaceId: w.id, titulo: 'Lista de espera', descricao: '' })
    const velha = db.criaTarefa({ workspaceId: w.id, titulo: 'Coisa antiga', descricao: '' })
    db.atualizaTarefa(velha.id, { arquivada: true })
    motor.enfileira(
      db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'triagem' }),
    )
    await motor.ocioso()
    const lista = JSON.stringify(prov.pedidos[1]?.turnos)
    expect(lista).toContain('#1 [doing] Agente lê o quadro · owner: Bruno · priority high · plan 1/2')
    expect(lista).toContain('#2 [to do] Lista de espera · owner: nobody')
    // arquivada só aparece quando pedem
    expect(lista).not.toContain('Coisa antiga')
    const semDono = JSON.stringify(prov.pedidos[2]?.turnos?.at(-1))
    expect(semDono).toContain('Lista de espera')
    expect(semDono).not.toContain('Agente lê o quadro')
    const lida = resultados(prov)
    expect(lida).toContain('listar e ler pelo número, só leitura')
    expect(lida).toContain('[x] ferramenta de listar (checked: teste passa)')
    expect(lida).toContain('[ ] ferramenta de ler')
    expect(lida).toContain('Ana: revisão passa pelo Téo')
    expect(lida).toContain('Created by Ana')
  })

  test('an agent from another department does not read the task, nor comment on it', async () => {
    const prov = roteiro([
      chama('ler_tarefa', { numero: 1 }),
      chama('comentar_tarefa', { numero: 1, texto: 'oi' }),
      fala('ok'),
    ])
    const { db, w, motor, agente, conversa, novo } = cena(prov)
    const eng = db.criaSetor(w.id, { nome: 'Engenharia', cor: 'blue' })
    const prod = db.criaSetor(w.id, { nome: 'Produto', cor: 'green' })
    const bruno = novo('Bruno')
    db.atualizaAgente(bruno.id, { setorId: eng.id })
    db.atualizaAgente(agente.id, { setorId: prod.id, acessos: { tarefas: 'escrever' } })
    db.criaTarefa({ workspaceId: w.id, titulo: 'Cofre', descricao: 'segredo do setor', agenteId: bruno.id })
    motor.enfileira(
      db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'ler' }),
    )
    await motor.ocioso()
    const r = resultados(prov)
    expect(r).toContain('there is no task #1 that you can see')
    expect(r).not.toContain('segredo do setor')
    expect(db.tarefas(w.id)[0]?.comentarios).toHaveLength(0)
  })

  test('with read-only tasks, the agent has the board read tools and none that change', async () => {
    const prov = roteiro([fala('ok')])
    const { db, w, motor, agente, conversa } = cena(prov)
    motor.enfileira(
      db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'oi' }),
    )
    await motor.ocioso()
    const nomes = (prov.pedidos[0]?.ferramentas ?? []).map((f) => f.nome)
    expect(nomes).toContain('ver_quadro')
    expect(nomes).toContain('ler_tarefa')
    expect(nomes).not.toContain('criar_tarefa')
    expect(nomes).not.toContain('comentar_tarefa')
  })
})

describe('speak only when something changes', () => {
  test('a status with nothing new is recognized; one that brings a new fact is not', () => {
    for (const t of [
      'Continua parado: o computador do Davi não responde.',
      'Sigo esperando o Enrick trocar a chave do GitHub.',
      'O GitHub ainda está fora do ar para nós.',
      'Nada mudou desde a última conferida.',
      'Sem novidade na #597.',
      'As tarefas seguem bloqueadas pela máquina.',
    ])
      expect(ehStatusSemNovidade(t)).toBe(true)
    for (const t of [
      'O GitHub voltou. Sigo com o PR.',
      'Abri o PR #654, ainda esperando a revisão.',
      'Terminei a #597; continua parado só o deploy.',
      'Bom dia! Vou começar pela #592.',
      '',
      `Continua parado. ${'detalhe '.repeat(120)}`,
    ])
      expect(ehStatusSemNovidade(t)).toBe(false)
  })

  test('num retorno, o segundo "continua parado" seguido fica calado; a novidade sai', async () => {
    const prov = roteiro([
      fala('Continua parado: o computador do Davi não responde.'),
      fala('Sigo esperando o computador do Davi voltar.'),
      fala('O computador do Davi voltou. Sigo com a #594.'),
    ])
    const { db, w, motor, agente, conversa } = cena(prov)
    const rotina = db.criaRotina({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Retorno',
      quando: 'once',
      instrucao: 'confira',
      conversaId: conversa.id,
      proximaEm: Date.now() + 3_600_000,
    })
    for (let i = 0; i < 3; i++) {
      motor.enfileira(
        db.criaExecucao({
          workspaceId: w.id,
          agenteId: agente.id,
          conversaId: conversa.id,
          rotinaId: rotina.id,
          pedido: 'confira',
        }),
      )
      await motor.ocioso()
    }
    const textos = db
      .mensagens(conversa.id)
      .filter((m) => m.autorTipo === 'agente')
      .map((m) => m.texto)
    expect(textos).toEqual([
      'Continua parado: o computador do Davi não responde.',
      'O computador do Davi voltou. Sigo com a #594.',
    ])
    expect(db.eventos(w.id).some((ev) => ev.tipo === 'agente.calou')).toBe(true)
  })

  test('whoever was called by a person always answers, even with nothing new', async () => {
    const prov = roteiro([fala('Continua parado.'), fala('Continua parado, sem resposta do GitHub.')])
    const { db, w, p, motor, agente, conversa } = cena(prov)
    for (const texto of ['como está?', 'e agora?']) {
      const m = db.criaMensagem({ conversaId: conversa.id, autorTipo: 'pessoa', autorId: p.id, texto })
      motor.recebe({
        workspaceId: w.id,
        agenteId: agente.id,
        tipo: 'message',
        chave: `mensagem:${m.id}`,
        conversaId: conversa.id,
        pessoaId: p.id,
        texto,
      })
      await motor.ocioso()
    }
    const textos = db.mensagens(conversa.id).filter((m) => m.autorTipo === 'agente')
    expect(textos).toHaveLength(2)
  })
})
