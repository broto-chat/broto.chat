/**
 * Agentes conversam: falar num canal (com @ que acorda colegas) ou com uma pessoa, e perguntar à pessoa
 * com opções. Sem rede: o provedor segue um roteiro.
 */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Banco } from '@broto/db'
import type { Agente } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { FERRAMENTAS } from './ferramentas'
import type { Ferramenta } from './ferramentas/comum'
import type { Chamada, Pedido, Provedor, Resposta } from './historico'
import { Motor } from './motor'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

/** Cada agente segue o seu roteiro: uma chamada de ferramenta por volta e, no fim, um texto. */
function roteiros(por: Record<string, Chamada[]>): (a: Agente) => Provedor {
  const passo = new Map<string, number>()
  const vistos: Record<string, Pedido[]> = {}
  const f = (a: Agente): Provedor => ({
    async responde(p: Pedido): Promise<Resposta> {
      vistos[a.nome] = [...(vistos[a.nome] ?? []), p]
      const i = passo.get(a.nome) ?? 0
      passo.set(a.nome, i + 1)
      const c = por[a.nome]?.[i]
      return { texto: c ? '' : `pronto (${a.nome})`, chamadas: c ? [c] : [], uso: { entrada: 1, saida: 1 } }
    },
  })
  return Object.assign(f, { vistos })
}

function prepara(por: Record<string, Chamada[]>) {
  const dataDir = pastaTemporaria('broto-conversam-')
  pastas.push(dataDir)
  const db = new Banco()
  const p = db.criaPessoa('ana@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const r = roteiros(por)
  const motor = new Motor({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: (a) => r(a),
  })
  const novo = (nome: string) =>
    db.criaAgente(w.id, {
      nome,
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      acessos: { conversas: 'escrever' },
      responsavelId: p.id,
    })
  const teo = novo('Teo')
  const bia = novo('Bia')
  const canal = db.criaConversa(w.id, 'channel', 'produto', [])
  db.adicionaParticipante(canal.id, { tipo: 'agent', id: teo.id })
  const conversa = motor.direta(w.id, p.id, teo)
  const pede = (texto: string) => {
    db.criaMensagem({ conversaId: conversa.id, autorTipo: 'person', autorId: p.id, texto })
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: teo.id,
      conversaId: conversa.id,
      pedido: texto,
      pessoaId: p.id,
    })
    motor.enfileira(e)
    return e
  }
  return { db, p, w, motor, teo, bia, canal, conversa, pede }
}

const chama = (nome: string, argumentos: Record<string, unknown>): Chamada => ({
  id: `c-${nome}`,
  nome,
  argumentos,
})

describe('agentes conversam', () => {
  test('talking in the channel: the message goes out there, @Bia wakes Bia, and the conversation shows where it went', async () => {
    const { db, motor, canal, conversa, bia, pede } = prepara({
      Teo: [chama('falar', { para: '#produto', texto: '@Bia o deploy de hoje saiu, confere o painel?' })],
    })
    pede('avise o time no #produto')
    await motor.ocioso()
    const noCanal = db.mensagens(canal.id)
    expect(noCanal.some((m) => m.autorTipo === 'agent' && m.texto.includes('deploy'))).toBe(true)
    // a Bia foi acordada no canal e respondeu lá
    expect(noCanal.some((m) => m.autorTipo === 'agent' && m.autorId === bia.id)).toBe(true)
    const final = db.mensagens(conversa.id).at(-1)
    expect(final?.partes.some((x) => x.tipo === 'speech' && x.onde === '#produto')).toBe(true)
  })

  test('whoever was woken by another agent wakes nobody else (no ping-pong)', async () => {
    const { db, motor, canal, teo, pede } = prepara({
      Teo: [chama('falar', { para: '#produto', texto: '@Bia pode olhar?' })],
      Bia: [chama('falar', { para: '#produto', texto: '@Teo I looked, and you?' })],
    })
    db.adicionaParticipante(canal.id, { tipo: 'agent', id: teo.id })
    pede('avise a Bia')
    await motor.ocioso()
    const doTeo = db.execucoes(canal.workspaceId, { limite: 50 }).filter((e) => e.agenteId === teo.id)
    // o Teo rodou uma vez só (o pedido da Ana); a menção da Bia não o acordou de novo
    expect(doTeo).toHaveLength(1)
  })

  test('a channel out of reach and an unknown person become a clear error', async () => {
    const { db, motor, conversa, pede, w } = prepara({
      Teo: [chama('falar', { para: '#vendas', texto: 'oi' }), chama('falar', { para: 'Zeca', texto: 'oi' })],
    })
    db.criaConversa(w.id, 'channel', 'vendas', [])
    pede('fale com todo mundo')
    await motor.ocioso()
    const passos = db
      .mensagens(conversa.id)
      .flatMap((m) => m.partes)
      .flatMap((x) => (x.tipo === 'steps' ? x.itens : []))
    expect(passos.filter((x) => x.estado === 'falhou')).toHaveLength(2)
  })

  test("talking with an agent's name teaches chamar_agente, with or without #", async () => {
    const { db, teo, conversa, w } = prepara({})
    const execucao = db.criaExecucao({
      workspaceId: w.id,
      agenteId: teo.id,
      conversaId: conversa.id,
      pedido: 'x',
    })
    const falar = FERRAMENTAS.find((f) => f.nome === 'falar')
    const ctx = { db, agente: teo, execucao, partes: [] } as unknown as Parameters<Ferramenta['executa']>[0]
    for (const para of ['Bia', '#Bia', '@bia'])
      await expect(falar?.executa(ctx, { para, texto: 'oi' })).rejects.toThrow(
        'Bia is an agent, not a person or channel. To ask for something and wait for the answer, use chamar_agente',
      )
  })

  test('talking to a person goes to their direct conversation with the agent', async () => {
    const { db, motor, p, teo, w, pede } = prepara({
      Teo: [chama('falar', { para: 'Ana', texto: 'Terminei.' })],
    })
    const outra = db.criaPessoa('rui@b.c', 'Rui', 'x')
    db.adicionaMembro(w.id, outra.id, 'member')
    // a Ana pede numa conversa com o Rui presente? Não: o Teo fala com a Ana, numa conversa direta nova
    const e = pede('me avise')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('ready')
    const direta = motor.direta(w.id, p.id, teo)
    expect(db.mensagens(direta.id).length).toBeGreaterThan(0)
  })

  test('asking: waits for the answer and the agent carries on with it', async () => {
    const { db, motor, p, w, pede } = prepara({
      Teo: [chama('perguntar', { pergunta: 'Which environment?', opcoes: ['production', 'staging'] })],
    })
    const e = pede('suba a versão')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('waiting')
    const [ap] = db.aprovacoes(w.id, 'pending')
    expect(ap?.ferramenta).toBe('perguntar')
    db.respondeAprovacao(ap?.id ?? '', 'teste')
    motor.decide(ap?.id ?? '', 'approved', p.id)
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('ready')
    expect(db.aprovacao(ap?.id ?? '')?.resposta).toBe('teste')
  })
})
