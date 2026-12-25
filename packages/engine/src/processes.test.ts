/** ADR 0080: processos em segundo plano e a vigia que acorda o agente quando eles terminam. Sem rede. */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { Engine } from './engine'
import { TOOLS } from './tools'
import { agentFolder } from './tools/common'
import { describeProcess } from './tools/processes'

const folders: string[] = []
const engines: Engine[] = []
afterEach(async () => {
  for (const m of engines.splice(0)) {
    m.processos.end()
    await m.idle()
  }
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

function scene(vault?: () => Promise<string | null>) {
  const dir = temporaryFolder('broto-processos-')
  folders.push(dir)
  const db = new Db(join(dir, 'broto.db'))
  const engine = new Engine({
    db,
    dataDir: dir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    juntaMs: 0,
    ...(vault ? { cofre: vault } : {}),
  })
  engines.push(engine)
  const p = db.createPerson('a@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const agent = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { comandos: 'escrever' },
    responsavelId: p.id,
  })
  const conversation = engine.direct(w.id, p.id, agent)
  const received: { chave: string; texto: string }[] = []
  // o que interessa aqui é o que chega ao agente, não a execução que viria depois
  engine.receive = ((e: { chave: string; texto: string }) => {
    received.push({ chave: e.chave, texto: e.texto })
  }) as unknown as Engine['receive']
  return {
    db,
    motor: engine,
    p,
    w,
    agente: agent,
    conversa: conversation,
    recebidos: received,
    pasta: agentFolder(dir, agent.id),
  }
}

const tool = (name: string) => {
  const f = TOOLS.find((x) => x.nome === name)
  if (!f) throw new Error(`sem ${name}`)
  return f
}

async function wait(condition: () => boolean, ms = 5000) {
  const end = Date.now() + ms
  while (!condition()) {
    if (Date.now() > end) throw new Error('tempo esgotado')
    await Bun.sleep(25)
  }
}

describe('describeProcess', () => {
  test('rodando, terminado, parado e perdido', () => {
    expect(describeProcess({ estado: 'rodando', inicio: 0, fim: null, codigo: null }, 90_000)).toBe(
      'running for 2 min',
    )
    expect(describeProcess({ estado: 'terminou', inicio: 0, fim: 4000, codigo: 0 })).toBe(
      'finished with code 0 in 4 s',
    )
    expect(describeProcess({ estado: 'parado', inicio: 0, fim: 1, codigo: null })).toBe('stopped')
    expect(describeProcess({ estado: 'perdido', inicio: 0, fim: null, codigo: null })).toContain('lost')
  })
})

describe('processos em segundo plano', () => {
  function ctxOf(c: ReturnType<typeof scene>) {
    return {
      db: c.db,
      agente: c.agente,
      pasta: c.pasta,
      processos: c.motor.processos,
      execucao: { id: 'e1', conversaId: c.conversa.id, threadId: null, pessoaId: c.p.id },
    }
  }

  test('starts, leaves a trace, creates the watch and wakes the agent when it ends', async () => {
    const c = scene()
    // biome-ignore lint/suspicious/noExplicitAny: contexto mínimo, só o que as ferramentas usam
    const ctx = ctxOf(c) as any
    const r = await tool('processo_iniciar').executa(ctx, {
      comando: 'echo "Local: http://localhost:5173"; sleep 0.3; echo feito; exit 3',
      nome: 'dev',
    })
    expect(String(r)).toContain('in the background')
    const [watcher] = c.db.agentWatchers(c.agente.id, true)
    expect(watcher?.tipo).toBe('process')
    expect(watcher?.conversaId).toBe(c.conversa.id)
    const id = String(watcher?.alvo.processo)

    // ainda rodando: a vigia só remarca
    c.db.updateWatcher(watcher?.id as string, { proximaEm: 0 })
    await c.motor.verifyWatchers()
    expect(c.recebidos).toHaveLength(0)
    c.db.updateWatcher(watcher?.id as string, { proximaEm: 0 })
    const list = String(await tool('processo_ver').executa(ctx, {}))
    expect(list).toContain(id)
    await wait(() => c.motor.processos.sees(c.agente.id, c.pasta, id).saida.includes('5173'))
    const seen = String(await tool('processo_ver').executa(ctx, { id }))
    expect(seen).toContain('5173')

    await wait(() => c.motor.processos.sees(c.agente.id, c.pasta, id).estado !== 'rodando')
    await c.motor.verifyWatchers()
    expect(c.recebidos).toHaveLength(1)
    expect(c.recebidos[0]?.chave).toBe(`vigia:${watcher?.id}`)
    expect(c.recebidos[0]?.texto).toContain('code 3')
    expect(c.recebidos[0]?.texto).toContain('feito')
    expect(c.db.watcher(watcher?.id as string)?.estado).toBe('fired')

    // dispara uma vez só
    await c.motor.verifyWatchers()
    expect(c.recebidos).toHaveLength(1)
  })

  test('a process started by an outside run leaves the mark on the watch', async () => {
    const c = scene()
    const base = ctxOf(c)
    for (const outsideOrigin of [false, true]) {
      // biome-ignore lint/suspicious/noExplicitAny: idem
      const ctx = { ...base, execucao: { ...base.execucao, outsideOrigin } } as any
      await tool('processo_iniciar').executa(ctx, { comando: 'sleep 30' })
      const [watcher] = c.db.agentWatchers(c.agente.id, true)
      expect(watcher?.alvo.outsideOrigin === true).toBe(outsideOrigin)
      await tool('processo_parar').executa(ctx, { id: String(watcher?.alvo.processo) })
    }
  })

  test('a process stopped on purpose cancels the watch and nobody is woken', async () => {
    const c = scene()
    // biome-ignore lint/suspicious/noExplicitAny: idem
    const ctx = ctxOf(c) as any
    await tool('processo_iniciar').executa(ctx, { comando: 'sleep 30' })
    const [watcher] = c.db.agentWatchers(c.agente.id, true)
    const id = String(watcher?.alvo.processo)
    expect(String(await tool('processo_parar').executa(ctx, { id }))).toContain('stopped')
    expect(c.db.watcher(watcher?.id as string)?.estado).toBe('canceled')
    await c.motor.verifyWatchers()
    expect(c.recebidos).toHaveLength(0)
  })

  test('an expired watch wakes nobody', async () => {
    const c = scene()
    const v = c.db.createWatcher({
      workspaceId: c.w.id,
      agenteId: c.agente.id,
      conversaId: c.conversa.id,
      threadId: null,
      pessoaId: c.p.id,
      tipo: 'process',
      alvo: { processo: 'nao-existe' },
      motivo: 'x',
      proximaEm: 0,
      expiraEm: Date.now() - 1,
    })
    await c.motor.verifyWatchers()
    expect(c.db.watcher(v.id)?.estado).toBe('expired')
    expect(c.recebidos).toHaveLength(0)
  })

  test('without the process manager the tool refuses', async () => {
    const c = scene()
    // biome-ignore lint/suspicious/noExplicitAny: idem
    const ctx = { ...ctxOf(c), processos: undefined } as any
    await expect(tool('processo_iniciar').executa(ctx, { comando: 'true' })).rejects.toThrow('not available')
  })

  test('output with a vault key reaches the agent masked', async () => {
    const secret = 'tok-super-secreto-123'
    const c = scene(async () => secret)
    c.db.createVaultItem(
      {
        workspaceId: c.w.id,
        tipo: 'chave',
        nome: 'API_TOKEN',
        site: '',
        usuario: '',
        descricao: '',
        agentes: null,
        criadoPor: c.p.id,
      },
      'cifrado',
    )
    // biome-ignore lint/suspicious/noExplicitAny: idem
    const ctx = { ...ctxOf(c), cofre: async () => secret } as any
    await tool('processo_iniciar').executa(ctx, {
      comando: 'echo "token=$API_TOKEN"',
      segredos: ['API_TOKEN'],
    })
    const [v] = c.db.agentWatchers(c.agente.id, true)
    const id = String(v?.alvo.processo)
    expect(v?.alvo.segredos).toEqual(['API_TOKEN'])
    await wait(() => c.motor.processos.sees(c.agente.id, c.pasta, id).estado !== 'rodando')
    expect(String(await tool('processo_ver').executa(ctx, { id }))).not.toContain(secret)
    c.db.updateWatcher(v?.id as string, { proximaEm: 0 })
    await c.motor.verifyWatchers()
    expect(c.recebidos[0]?.texto).toContain('token=••••')
    expect(c.recebidos[0]?.texto).not.toContain(secret)
  })

  test('unable to fetch the key again (restart), the output is withheld', async () => {
    const c = scene(async () => null)
    const p = c.motor.processos.start({
      agente: c.agente.id,
      pasta: c.pasta,
      comando: 'echo vazou-isto',
      nome: 'teste',
      segredos: ['API_TOKEN'],
    })
    const v = c.db.createWatcher({
      workspaceId: c.w.id,
      agenteId: c.agente.id,
      conversaId: c.conversa.id,
      threadId: null,
      pessoaId: c.p.id,
      tipo: 'process',
      alvo: { processo: p.id, nome: p.nome, segredos: ['API_TOKEN'] },
      motivo: 'x',
      proximaEm: 0,
      expiraEm: Date.now() + 60_000,
    })
    await wait(() => c.motor.processos.sees(c.agente.id, c.pasta, p.id).estado !== 'rodando')
    await c.motor.verifyWatchers()
    expect(c.db.watcher(v.id)?.estado).toBe('fired')
    expect(c.recebidos[0]?.texto).not.toContain('vazou-isto')
    expect(c.recebidos[0]?.texto).toContain('withheld')
  })
})
