/**
 * Fluxos entre pessoas e agentes: a resposta com @ acorda o colega, a cadeia tem limite, o status
 * repetido não sai e a promessa de voltar vira um retorno marcado. Sem rede.
 */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Banco } from '@broto/db'
import type { Agente } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import type { Pedido, Provedor, Resposta } from './historico'
import { Motor } from './motor'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

function prepara(
  falas: Record<string, string[]>,
  o: { provedor?: Agente['provedor']; juiz?: (ped: Pedido) => string } = {},
) {
  const dataDir = pastaTemporaria('broto-fluxos-')
  pastas.push(dataDir)
  const db = new Banco()
  const p = db.criaPessoa('ana@b.c', 'Enrick', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const vez = new Map<string, number>()
  const pedidos: Record<string, Pedido[]> = {}
  const provedor = (a: Agente): Provedor => ({
    async responde(ped: Pedido): Promise<Resposta> {
      if (ped.leve && o.juiz) return { texto: o.juiz(ped), chamadas: [], uso: { entrada: 7, saida: 1 } }
      pedidos[a.nome] = [...(pedidos[a.nome] ?? []), ped]
      const i = vez.get(a.nome) ?? 0
      vez.set(a.nome, i + 1)
      return {
        texto: falas[a.nome]?.[i] ?? falas[a.nome]?.at(-1) ?? 'ok',
        chamadas: [],
        uso: { entrada: 1, saida: 1 },
      }
    },
  })
  const motor = new Motor({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: provedor,
    paralelas: 8,
    juntaMs: 0,
  })
  const ag = (nome: string) =>
    db.criaAgente(w.id, {
      nome,
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: o.provedor ?? 'demo',
      modelo: 'demo',
      acessos: { conversas: 'escrever' },
      responsavelId: p.id,
    })
  const [max, rui, lia] = [ag('Max'), ag('Rui'), ag('Lia')]
  const canal = db.criaConversa(w.id, 'channel', 'tarefas', [{ tipo: 'person', id: p.id }])
  for (const a of [max, rui, lia]) db.adicionaParticipante(canal.id, { tipo: 'agent', id: a.id })
  const pessoaFala = (para: Agente, texto: string) => {
    const m = db.criaMensagem({ conversaId: canal.id, autorTipo: 'person', autorId: p.id, texto })
    motor.recebe({
      workspaceId: w.id,
      agenteId: para.id,
      tipo: 'message',
      chave: `mensagem:${m.id}:${para.id}`,
      conversaId: canal.id,
      pessoaId: p.id,
      texto,
      titulo: texto,
      prontoEm: Date.now(),
    })
  }
  const doCanal = () =>
    db
      .mensagens(canal.id, { limite: 100 })
      .map((m) => `${db.agente(m.autorId ?? '')?.nome ?? 'Enrick'}: ${m.texto}`)
  return { db, w, motor, max, rui, lia, canal, pessoaFala, doCanal, pedidos }
}

describe('fluxos entre agentes', () => {
  test('a reply with @ wakes the colleague, and the PM, dev and QA chain moves on its own', async () => {
    const f = prepara({
      Max: ['Refined #1. @Rui can start from the new branch.'],
      Rui: ['Abri o PR 12 da #1. @Lia, revisa por favor.'],
      Lia: ['Revisei o PR 12: aprovado.'],
    })
    f.pessoaFala(f.max, '@Max refina a tarefa 1 e distribui')
    await f.motor.ocioso(10_000)
    expect(f.doCanal()).toEqual([
      'Enrick: @Max refina a tarefa 1 e distribui',
      'Max: Refined #1. @Rui can start from the new branch.',
      'Rui: Abri o PR 12 da #1. @Lia, revisa por favor.',
      'Lia: Revisei o PR 12: aprovado.',
    ])
  })

  test('a colleague is woken only when the message has something for them', async () => {
    const vistos: string[] = []
    const f = prepara(
      {
        Max: [
          'Started #1. When the PR opens I will call @Rui.',
          '@Rui the PR 12 of #1 is open, review it please.',
        ],
        Rui: ['Reviewed PR 12: approved.'],
      },
      {
        provedor: 'claude-code',
        juiz: (ped) => {
          const ultimo = ped.turnos.at(-1)
          const texto = ultimo?.papel === 'usuario' ? ultimo.texto : ''
          vistos.push(texto)
          return texto.includes('review it') ? 'yes' : 'no'
        },
      },
    )
    f.pessoaFala(f.max, '@Max start #1')
    await f.motor.ocioso(10_000)
    expect(f.doCanal()).toEqual([
      'Enrick: @Max start #1',
      'Max: Started #1. When the PR opens I will call @Rui.',
    ])
    expect(f.db.eventos(f.w.id, 5, { tipo: 'agente.nao_acordou' })).toHaveLength(1)
    expect(vistos[0]).toContain('Teammate: Rui')
    const daMax = f.db.execucoes(f.w.id, { limite: 5 }).find((x) => x.agenteId === f.max.id)
    expect(daMax?.tokensEntrada).toBe(8)
    f.pessoaFala(f.max, '@Max open the PR')
    await f.motor.ocioso(10_000)
    expect(f.doCanal().at(-1)).toBe('Rui: Reviewed PR 12: approved.')
  })

  test('when the judge fails, the colleague is woken as before', async () => {
    const f = prepara(
      { Max: ['Started #1. When the PR opens I will call @Rui.'], Rui: ['Here.'] },
      {
        provedor: 'claude-code',
        juiz: () => {
          throw new Error('no account')
        },
      },
    )
    f.pessoaFala(f.max, '@Max start #1')
    await f.motor.ocioso(10_000)
    expect(f.doCanal().at(-1)).toBe('Rui: Here.')
  })

  test('two agents calling each other endlessly stop at the chain limit', async () => {
    const f = prepara({ Max: ['@Rui what now?'], Rui: ['@Max I do not know, and you?'] })
    f.pessoaFala(f.max, '@Max fala com o Rui')
    await f.motor.ocioso(15_000)
    const doAgente = f.doCanal().filter((l) => !l.startsWith('Enrick'))
    expect(doAgente.length).toBeLessThanOrEqual(7)
    expect(f.db.eventos(f.w.id, 20, { tipo: 'agente.cadeia_longa' })).toHaveLength(1)
  }, 30_000)

  test('woken by a colleague, the agent does not repeat the same status', async () => {
    const status = 'Task #1 is still stalled. Rui has not started and has not answered.'
    const f = prepara({ Max: [status, `${status.replace('continua parada', 'segue parada')}`] })
    for (const n of [1, 2]) {
      f.motor.recebe({
        workspaceId: f.w.id,
        agenteId: f.max.id,
        tipo: 'message',
        chave: `marca:x${n}:${f.max.id}:1`,
        conversaId: f.canal.id,
        texto: 'Rui escreveu: preciso do seu ok',
        titulo: 'aviso',
        prontoEm: Date.now(),
      })
      await f.motor.ocioso(5000)
    }
    expect(f.doCanal()).toEqual([`Max: ${status}`])
    expect(f.db.eventos(f.w.id, 5, { tipo: 'agente.calou' })).toHaveLength(1)
    expect(JSON.stringify(f.pedidos.Max?.[0]?.turnos)).toContain('not a person')
  })

  test('quem promete voltar ganha o retorno marcado', async () => {
    const f = prepara({ Max: ['Pedi ao Rui. Volto a olhar daqui a duas horas.'] })
    f.pessoaFala(f.max, '@Max como está a #1?')
    await f.motor.ocioso(5000)
    const r = f.db.rotinas(f.w.id).find((x) => x.nome.startsWith('Retorno:'))
    expect(r?.conversaId).toBe(f.canal.id)
    expect((r?.proximaEm ?? 0) - Date.now()).toBeGreaterThan(110 * 60_000)
  })
})
