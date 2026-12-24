/** ADR 0084: trabalho em segundo plano do próprio agente, sem segurar a conversa. Sem rede. */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import type { Run } from '@broto/tipos'
import { temporaryFolder } from '@broto/tipos/temporary'
import { TOOLS } from './tools'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

function scene() {
  const dir = temporaryFolder('broto-sp-')
  folders.push(dir)
  const db = new Db(join(dir, 'broto.db'))
  const p = db.createPerson('a@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const agent = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { tarefas: 'escrever' },
    responsavelId: p.id,
  })
  const conversation = db.createConversation(w.id, 'direct', '', [])
  const origin = db.createRun({
    workspaceId: w.id,
    agenteId: agent.id,
    conversaId: conversation.id,
    pessoaId: p.id,
    pedido: 'investiga os erros',
  })
  const queued: Run[] = []
  const stopped: string[] = []
  const ctx = {
    db,
    agente: agent,
    execucao: origin,
    enfileira: (x: Run) => queued.push(x),
    paraTrabalho: (id: string) => {
      stopped.push(id)
      db.updateRun(id, { estado: 'stopped' })
    },
  }
  return {
    db,
    w,
    p,
    agente: agent,
    conversa: conversation,
    origem: origin,
    ctx,
    enfileiradas: queued,
    paradas: stopped,
  }
}
const exec = (name: string, ctx: unknown, a: Record<string, unknown>) =>
  // biome-ignore lint/suspicious/noExplicitAny: contexto mínimo, só o que as ferramentas usam
  (TOOLS.find((f) => f.nome === name) as any).executa(ctx, a) as Promise<string>

describe('trabalhar_em_segundo_plano', () => {
  test('creates a run of the same agent in the same conversation, which does not occupy the agent', async () => {
    const c = scene()
    c.db.updateRun(c.origem.id, { estado: 'ready' })
    const r = await exec('trabalhar_em_segundo_plano', c.ctx, {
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
    expect(c.db.busyAgents().has(c.agente.id)).toBe(false)
    expect(c.db.agentJobs(c.agente.id).map((t) => t.id)).toEqual([x?.id as string])
  })

  test('does not nest, needs a conversation and has a limit of 3 running', async () => {
    const c = scene()
    for (let i = 0; i < 3; i++)
      await exec('trabalhar_em_segundo_plano', c.ctx, { titulo: `t${i}`, pedido: 'x' })
    await expect(exec('trabalhar_em_segundo_plano', c.ctx, { titulo: 't4', pedido: 'x' })).rejects.toThrow(
      'already have 3',
    )
    const inside = { ...c.ctx, execucao: c.enfileiradas[0] }
    await expect(exec('trabalhar_em_segundo_plano', inside, { titulo: 'y', pedido: 'y' })).rejects.toThrow(
      'do it right here',
    )
    const without = { ...c.ctx, execucao: { ...c.origem, conversaId: null } }
    await expect(exec('trabalhar_em_segundo_plano', without, { titulo: 'y', pedido: 'y' })).rejects.toThrow(
      'conversation',
    )
  })

  test('ver_trabalhos lists and parar_trabalho stops only your own', async () => {
    const c = scene()
    expect(await exec('ver_trabalhos', c.ctx, {})).toContain('no background jobs')
    await exec('trabalhar_em_segundo_plano', c.ctx, { titulo: 'montar o site', pedido: 'x' })
    const id = c.enfileiradas[0]?.id as string
    expect(await exec('ver_trabalhos', c.ctx, {})).toContain(`${id} · montar o site · queued`)
    await expect(exec('parar_trabalho', c.ctx, { id: c.origem.id })).rejects.toThrow('does not exist')
    expect(await exec('parar_trabalho', c.ctx, { id })).toBe('Stopped.')
    expect(c.paradas).toEqual([id])
    expect(await exec('parar_trabalho', c.ctx, { id })).toContain('already finished')
  })
})

describe('response time', () => {
  test('in the background the session goes up to 3 h; in the conversation, the usual limit', async () => {
    const { responseTime: tempoDaResposta } = await import('./engine/exec')
    expect(tempoDaResposta({ segundoPlano: true }, 30 * 60_000)).toBe(3 * 60 * 60_000)
    expect(tempoDaResposta({}, 30 * 60_000)).toBe(30 * 60_000)
    // um limite maior configurado vale também em segundo plano
    expect(tempoDaResposta({ segundoPlano: true }, 5 * 60 * 60_000)).toBe(5 * 60 * 60_000)
  })
})
