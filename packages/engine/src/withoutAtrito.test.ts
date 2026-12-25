import { afterEach, describe, expect, setSystemTime, test } from 'bun:test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import type { AccountOptions } from './accounts'
import { blockedStash, isHeavy, LoadBrake, withCheckedDisk, withPipefail } from './brake'
import { Engine } from './engine'
import type { Call, Provider, RequestRecord, ResponseRecord } from './history'
import { adrNumbers } from './tools/commands'
import { agentFolder } from './tools/common'

// O que travou o time do próprio broto.chat em 16/12/2026: uma máquina para 14 agentes, uma conta
// de IA, todo mundo começando junto e se atrapalhando nas mesmas cópias.

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

function script(
  responses: ((p: RequestRecord) => ResponseRecord)[],
): Provider & { pedidos: RequestRecord[] } {
  const requests: RequestRecord[] = []
  return {
    pedidos: requests,
    async responde(p) {
      requests.push({ ...p, turnos: structuredClone(p.turnos) })
      const r = responses[Math.min(requests.length - 1, responses.length - 1)]
      return r ? r(p) : { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
}
const speech = (text: string) => () => ({ texto: text, chamadas: [], uso: { entrada: 1, saida: 1 } })
const call = (name: string, args: Record<string, unknown>) => (): ResponseRecord => ({
  texto: '',
  chamadas: [{ id: `c${Math.random().toString(36).slice(2, 7)}`, nome: name, argumentos: args } as Call],
  uso: { entrada: 1, saida: 1 },
})

function scene(provider: Provider, extra: Partial<ConstructorParameters<typeof Engine>[0]> = {}) {
  const dataDir = temporaryFolder('broto-sematrito-')
  folders.push(dataDir)
  const db = new Db()
  const p = db.createPerson('a@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => provider,
    juntaMs: 0,
    ...extra,
  })
  const agent = db.createAgent(w.id, {
    nome: 'Caio',
    funcao: 'Dev full stack',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'claude-code',
    modelo: 'default',
    acessos: { comandos: 'escrever', tarefas: 'escrever', memoria: 'escrever' },
    responsavelId: p.id,
  })
  const conversation = engine.direct(w.id, p.id, agent)
  return { db, p, w, motor: engine, agente: agent, conversa: conversation, dataDir }
}

describe('machine load brake', () => {
  test('installing, mounting, testing and cloning are heavy; reading and a dev server are not', () => {
    for (const c of [
      'bun install',
      'cd x && npm ci',
      'pnpm add zod',
      'bun run build',
      'bun run typecheck',
      'bun test packages/engine',
      'npm run test -- --watch=false',
      'npx tsc --noEmit',
      'git clone https://github.com/o/r',
      'bun run app:mac',
      'bun run verificar --portoes',
      'pnpm run check',
      'uv run pytest',
      'go test ./...',
      'go vet ./...',
      'cargo clippy',
      'make lint',
      'ruff check .',
    ])
      expect(isHeavy(c)).toBe(true)
    for (const c of [
      'ls -la',
      'git status',
      'cat package.json',
      'bun run dev',
      'npm run dev',
      'tsc --version',
      'gh pr view 3',
      'go version',
      'make install-hooks',
    ])
      expect(isHeavy(c)).toBe(false)
  })

  test('two slots per machine; the third waits, and the slot is released on free', () => {
    const f = new LoadBrake(2)
    expect(f.attempt('mac', 'a', 'Dani', 'bun install')).toBe(true)
    expect(f.attempt('mac', 'b', 'Lia', 'bun test')).toBe(true)
    expect(f.attempt('mac', 'c', 'Bruno', 'bun run build')).toBe(false)
    // outra máquina tem as vagas dela
    expect(f.attempt('vps', 'c', 'Bruno', 'bun run build')).toBe(true)
    expect(f.whoUse('mac')).toEqual(['Dani (bun install)', 'Lia (bun test)'])
    f.release('a')
    expect(f.attempt('mac', 'd', 'Bruno', 'bun run build')).toBe(true)
  })

  test("a process's reservation moves to its id and is released when it ends", () => {
    const f = new LoadBrake(1)
    expect(f.attempt('mac', 'reserva', 'Téo', 'bun test')).toBe(true)
    f.passReserveForProcess('reserva', 'p123')
    expect(f.attempt('mac', 'outro', 'Lia', 'bun test')).toBe(false)
    f.release('p123')
    expect(f.attempt('mac', 'outro', 'Lia', 'bun test')).toBe(true)
  })

  test('a slot held by a vanished process releases itself after 45 minutes', () => {
    const start = Date.parse('2026-12-16T12:00:00Z')
    try {
      setSystemTime(new Date(start))
      const f = new LoadBrake(1)
      expect(f.attempt('mac', 'sumiu', 'Dani', 'bun install')).toBe(true)
      setSystemTime(new Date(start + 44 * 60_000))
      expect(f.attempt('mac', 'b', 'Lia', 'bun test')).toBe(false)
      setSystemTime(new Date(start + 46 * 60_000))
      expect(f.attempt('mac', 'b', 'Lia', 'bun test')).toBe(true)
    } finally {
      setSystemTime()
    }
  })

  test('waiting for the slot gives up at the deadline, without running', async () => {
    const f = new LoadBrake(1)
    f.attempt('mac', 'a', 'Dani', 'bun install')
    expect(await f.wait('mac', 'b', 'Lia', 'bun test', { maxMs: 50, passoMs: 10 })).toBe(false)
    setTimeout(() => f.release('a'), 30)
    expect(await f.wait('mac', 'b', 'Lia', 'bun test', { maxMs: 1000, passoMs: 10 })).toBe(true)
  })

  test('disk almost full: the heavy command does not even start and says how to free space', async () => {
    const exec = async (cmd: string) => {
      const p = Bun.spawn(['sh', '-c', cmd], { stdout: 'pipe', stderr: 'pipe' })
      const [output, error, code] = await Promise.all([
        new Response(p.stdout).text(),
        new Response(p.stderr).text(),
        p.exited,
      ])
      return { saida: output, erro: error, codigo: code }
    }
    // exigir mais espaço do que qualquer disco tem
    const full = await exec(withCheckedDisk('echo rodou', 1_000_000_000_000))
    expect(full.codigo).toBe(75)
    expect(full.saida).not.toContain('rodou')
    expect(full.erro).toContain('disk almost full')
    const slack = await exec(withCheckedDisk('echo rodou', 1))
    expect(slack.codigo).toBe(0)
    expect(slack.saida).toContain('rodou')
  })

  test('with pipefail, an install that failed midway through a pipe does not return "code 0"', async () => {
    const code = async (cmd: string) =>
      Bun.spawn(['bash', '-c', cmd], { stdout: 'ignore', stderr: 'ignore' }).exited
    expect(await code('false | cat')).toBe(0)
    expect(await code(withPipefail('false | cat'))).not.toBe(0)
    expect(await code(withPipefail('true | cat'))).toBe(0)
  })
})

describe('git stash comum', () => {
  test('stashing and popping from the shared stash is blocked; listing and applying by SHA is not', () => {
    for (const c of [
      'git stash',
      'git stash push -m x',
      'git stash -u',
      'git stash pop',
      'cd a && git stash && git pull',
      'git stash save wip',
    ])
      expect(blockedStash(c)).toContain('temporary commit')
    for (const c of ['git stash list', 'git stash show -p stash@{0}', 'git stash apply 1a2b3c', 'git status'])
      expect(blockedStash(c)).toBeNull()
  })
})

describe('ADR number', () => {
  test('reads the numbers from main and PR paths', () => {
    const output =
      'REPO https://github.com/o/r\ndocs/adr/0121-memoria.md\ndocs/adr/README.md\ndocs/adr/0122-notch.md\napps/x.ts\n0123-solto.md'
    expect(adrNumbers(output)).toEqual([121, 122, 123])
  })

  test('two agents reserving back to back get different numbers', async () => {
    const provider = script([
      call('reservar_adr', { pasta: 'repo', assunto: 'gradual rollout' }),
      call('reservar_adr', { pasta: 'repo', assunto: 'memory that learns' }),
      speech('reservei'),
    ])
    const { db, w, motor, agente, conversa, dataDir } = scene(provider)
    const repo = join(agentFolder(dataDir, agente.id), 'repo')
    mkdirSync(join(repo, 'docs', 'adr'), { recursive: true })
    writeFileSync(join(repo, 'docs', 'adr', '0121-a.md'), '# a')
    writeFileSync(join(repo, 'docs', 'adr', '0122-b.md'), '# b')
    const git = (...a: string[]) =>
      Bun.spawnSync(['git', ...a], { cwd: repo, stdout: 'ignore', stderr: 'ignore' })
    git('init', '-q')
    git('add', '.')
    git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'adr')
    motor.enqueue(
      db.createRun({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'adr' }),
    )
    await motor.idle()
    const [app] = db.approvals(w.id, 'pending')
    if (app) {
      motor.decide(app.id, 'approved', db.agent(agente.id)?.responsavelId ?? '')
      await motor.idle()
    }
    const results = JSON.stringify(provider.pedidos.at(-1)?.turnos)
    expect(results).toContain('Use ADR 0123')
    expect(results).toContain('Use ADR 0124')
  })
})

describe('esperar em vez de falhar', () => {
  const countAtLimit = (rollbackIn: number): AccountOptions => ({
    contaPara: () => ({ tipo: 'esgotadas', voltaEm: rollbackIn }),
  })

  test('AI account at the limit: waits in the queue without calling the AI, and whoever asked reads a single notice', async () => {
    const provider = script([speech('voltei')])
    const rollback = Date.now() + 3 * 3_600_000
    const { db, w, p, motor, agente, conversa } = scene(provider, { contas: countAtLimit(rollback) })
    db.createMessage({ conversaId: conversa.id, autorTipo: 'person', autorId: p.id, texto: 'oi' })
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'oi',
      pessoaId: p.id,
    })
    motor.enqueue(e)
    await motor.idle()
    // a vez chega de novo e a conta continua no limite: espera de novo, sem outro aviso
    db.updateRun(e.id, { tentarEm: Date.now() - 1 })
    motor.enqueue()
    await motor.idle()
    expect(provider.pedidos).toHaveLength(0)
    expect(db.getRun(e.id)?.estado).toBe('queued')
    expect(db.getRun(e.id)?.tentarEm).toBeGreaterThanOrEqual(rollback)
    const notices = db
      .messages(conversa.id)
      .filter((m) => m.texto.startsWith('O limite de uso da conta de IA'))
    expect(notices).toHaveLength(1)
  })

  test('a return flagged with the account at the limit waits quietly', async () => {
    const provider = script([speech('voltei')])
    const { db, w, motor, agente, conversa } = scene(provider, {
      contas: countAtLimit(Date.now() + 3_600_000),
    })
    const r = db.createRoutine({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Retorno: conferir',
      quando: 'once',
      instrucao: 'conferir',
      conversaId: conversa.id,
      proximaEm: Date.now() - 1,
    })
    motor.verifyRoutines()
    await motor.idle()
    expect(provider.pedidos).toHaveLength(0)
    expect(db.runs(w.id).find((x) => x.rotinaId === r.id)?.estado).toBe('queued')
    expect(db.messages(conversa.id)).toHaveLength(0)
  })

  test('machine down: the return waits for it to come back, quietly; the person asking gets an answer', async () => {
    const provider = script([speech('estou aqui')])
    let enabled = false
    const machines = {
      enabled: () => enabled,
      request: async <T>() => ({}) as T,
      assumedBy: () => null,
      wait: async () => {},
    }
    const { db, w, p, motor, agente, conversa } = scene(provider, { maquinas: machines })
    const mac = db.createMachine({ workspaceId: w.id, nome: 'Este servidor', tipo: 'server' }, 'h')
    db.updateAgent(agente.id, { maquinaId: mac.id })
    const r = db.createRoutine({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Retorno: ver a máquina',
      quando: 'once',
      instrucao: 'ver se a máquina voltou',
      conversaId: conversa.id,
      proximaEm: Date.now() - 1,
    })
    motor.verifyRoutines()
    await motor.idle()
    const result = db.runs(w.id).find((x) => x.rotinaId === r.id)
    expect(result?.estado).toBe('queued')
    expect(provider.pedidos).toHaveLength(0)
    // uma pessoa perguntando é respondida mesmo com a máquina fora
    db.createMessage({ conversaId: conversa.id, autorTipo: 'person', autorId: p.id, texto: 'status?' })
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'status?',
      pessoaId: p.id,
    })
    motor.enqueue(e)
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('ready')
    // a máquina voltou: o retorno roda na próxima vez da fila
    enabled = true
    db.updateRun(result?.id ?? '', { tentarEm: Date.now() - 1 })
    motor.enqueue()
    await motor.idle()
    expect(db.getRun(result?.id ?? '')?.estado).toBe('ready')
  })

  test('too much background work in the workspace: the next one waits its turn', () => {
    const { db, w, motor, agente, conversa } = scene(script([]))
    const fresh = () =>
      db.createRun({
        workspaceId: w.id,
        agenteId: agente.id,
        conversaId: conversa.id,
        pedido: 'x',
        segundoPlano: true,
      })
    const inIn = (motor as unknown as { emCurso: Map<string, AbortController> }).emCurso
    inIn.set(fresh().id, new AbortController())
    inIn.set(fresh().id, new AbortController())
    const third = fresh()
    const postpone = (
      motor as unknown as Record<string, (...a: unknown[]) => boolean>
    ).postponePreciseIf?.bind(motor)
    const ws = db.workspace(w.id)
    expect(postpone?.(third, db.agent(agente.id), ws)).toBe(true)
    expect(db.getRun(third.id)?.estado).toBe('queued')
    inIn.clear()
  })
})

describe('team incident', () => {
  test('whoever is not the lead notifies the lead once; the lead talks to the person', async () => {
    const provider = script([speech('ok')])
    const { db, w, motor, agente, conversa } = scene(provider)
    const lodi = db.createAgent(w.id, {
      nome: 'Lodi',
      funcao: 'Braço direito',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'claude-code',
      modelo: 'default',
      acessos: {},
      responsavelId: null,
    })
    const ws = db.workspace(w.id)
    if (ws) db.updateWorkspace(w.id, { ajustes: { ...ws.ajustes, principalId: lodi.id } })
    motor.enqueue(
      db.createRun({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'oi' }),
    )
    await motor.idle()
    const system = provider.pedidos[0]?.sistema ?? ''
    expect(system).toContain('is a single incident')
    expect(system).toContain('tell @Lodi once')
    expect(system).toContain('reservar_adr')
    expect(system).toContain(
      'Before long work (a board task, background work or a request with several steps), start by restating the goal in your own words',
    )
    expect(system).toContain('compartilhada/falhas-conhecidas.md')
  })
})
