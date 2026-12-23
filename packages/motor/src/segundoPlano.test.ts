/** ADR 0084: trabalho em segundo plano do próprio agente, sem segurar a conversa. Sem rede. */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import type { Execucao } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { FERRAMENTAS } from './ferramentas'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

function cena() {
  const dir = pastaTemporaria('broto-sp-')
  pastas.push(dir)
  const db = new Banco(join(dir, 'broto.db'))
  const p = db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const agente = db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { tarefas: 'escrever' },
    responsavelId: p.id,
  })
  const conversa = db.criaConversa(w.id, 'direta', '', [])
  const origem = db.criaExecucao({
    workspaceId: w.id,
    agenteId: agente.id,
    conversaId: conversa.id,
    pessoaId: p.id,
    pedido: 'investiga os erros',
  })
  const enfileiradas: Execucao[] = []
  const paradas: string[] = []
  const ctx = {
    db,
    agente,
    execucao: origem,
    enfileira: (x: Execucao) => enfileiradas.push(x),
    paraTrabalho: (id: string) => {
      paradas.push(id)
      db.atualizaExecucao(id, { estado: 'stopped' })
    },
  }
  return { db, w, p, agente, conversa, origem, ctx, enfileiradas, paradas }
}
const roda = (nome: string, ctx: unknown, a: Record<string, unknown>) =>
  // biome-ignore lint/suspicious/noExplicitAny: contexto mínimo, só o que as ferramentas usam
  (FERRAMENTAS.find((f) => f.nome === nome) as any).executa(ctx, a) as Promise<string>

describe('trabalhar_em_segundo_plano', () => {
  test('creates a run of the same agent in the same conversation, which does not occupy the agent', async () => {
    const c = cena()
    c.db.atualizaExecucao(c.origem.id, { estado: 'ready' })
    const r = await roda('trabalhar_em_segundo_plano', c.ctx, {
      titulo: 'revisar os erros de ontem',
      pedido: 'Leia os logs de ontem e diga o que mais falhou.',
    })
    expect(r).toContain('in the background')
    const [x] = c.enfileiradas
    expect(x?.segundoPlano).toBe(true)
    expect(x?.agenteId).toBe(c.agente.id)
    expect(x?.conversaId).toBe(c.conversa.id)
    expect(x?.titulo).toBe('Background: revisar os erros de ontem')
    expect(x?.pedido).toContain('report')
    // a execução em segundo plano na fila não segura a próxima mensagem do agente
    expect(c.db.agentesOcupados().has(c.agente.id)).toBe(false)
    expect(c.db.trabalhosDoAgente(c.agente.id).map((t) => t.id)).toEqual([x?.id as string])
  })

  test('does not nest, needs a conversation and has a limit of 3 running', async () => {
    const c = cena()
    for (let i = 0; i < 3; i++)
      await roda('trabalhar_em_segundo_plano', c.ctx, { titulo: `t${i}`, pedido: 'x' })
    await expect(roda('trabalhar_em_segundo_plano', c.ctx, { titulo: 't4', pedido: 'x' })).rejects.toThrow(
      'already have 3',
    )
    const dentro = { ...c.ctx, execucao: c.enfileiradas[0] }
    await expect(roda('trabalhar_em_segundo_plano', dentro, { titulo: 'y', pedido: 'y' })).rejects.toThrow(
      'do it right here',
    )
    const sem = { ...c.ctx, execucao: { ...c.origem, conversaId: null } }
    await expect(roda('trabalhar_em_segundo_plano', sem, { titulo: 'y', pedido: 'y' })).rejects.toThrow(
      'conversation',
    )
  })

  test('ver_trabalhos lists and parar_trabalho stops only your own', async () => {
    const c = cena()
    expect(await roda('ver_trabalhos', c.ctx, {})).toContain('no background jobs')
    await roda('trabalhar_em_segundo_plano', c.ctx, { titulo: 'montar o site', pedido: 'x' })
    const id = c.enfileiradas[0]?.id as string
    expect(await roda('ver_trabalhos', c.ctx, {})).toContain(`${id} · montar o site · queued`)
    await expect(roda('parar_trabalho', c.ctx, { id: c.origem.id })).rejects.toThrow('does not exist')
    expect(await roda('parar_trabalho', c.ctx, { id })).toBe('Stopped.')
    expect(c.paradas).toEqual([id])
    expect(await roda('parar_trabalho', c.ctx, { id })).toContain('already finished')
  })
})

describe('response time', () => {
  test('in the background the session goes up to 3 h; in the conversation, the usual limit', async () => {
    const { tempoDaResposta } = await import('./motor/roda')
    expect(tempoDaResposta({ segundoPlano: true }, 30 * 60_000)).toBe(3 * 60 * 60_000)
    expect(tempoDaResposta({}, 30 * 60_000)).toBe(30 * 60_000)
    // um limite maior configurado vale também em segundo plano
    expect(tempoDaResposta({ segundoPlano: true }, 5 * 60 * 60_000)).toBe(5 * 60 * 60_000)
  })
})
