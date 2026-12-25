import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Order } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { connectMachine } from './connect'

interface Answer {
  ok: boolean
  erro?: string
  dados?: Record<string, unknown>
}

describe.skipIf(process.platform !== 'darwin')('the connector with isolation on', () => {
  const base = realpathSync(temporaryFolder('broto-conector-'))
  const data = join(base, 'data')
  const raiz = join(data, 'computador')
  const folder = join(raiz, 'agentes', 'a')
  const secret = 'FAKE-SECRET-123'
  const waiting = new Map<string, (answer: Answer) => void>()
  let count = 0
  let send: (text: string) => void = () => {}
  let server: ReturnType<typeof Bun.serve>
  let machine: ReturnType<typeof connectMachine>
  const groups = new Set<number>()
  const killGroups = () => {
    for (const pid of groups)
      try {
        process.kill(-pid, 'SIGKILL')
      } catch {}
    groups.clear()
  }

  const order = (o: Order) =>
    new Promise<Answer>((done) => {
      const id = String(count++)
      waiting.set(id, done)
      send(JSON.stringify({ t: 'pede', id, ordem: o }))
    })
  const run = async (comando: string) =>
    (await order({ tipo: 'exec', agente: 'a', comando })).dados as { saida: string; codigo: number }

  beforeAll(async () => {
    mkdirSync(data, { recursive: true })
    writeFileSync(join(data, 'secret'), secret)
    const ready = Promise.withResolvers<null>()
    server = Bun.serve({
      port: 0,
      fetch: (req, s) => (s.upgrade(req, { data: null }) ? undefined : new Response('x', { status: 400 })),
      websocket: {
        message(ws, message) {
          const m = JSON.parse(String(message))
          if (m.t === 'ola') {
            send = (text) => ws.send(text)
            ready.resolve(null)
          } else if (m.t === 'resposta') waiting.get(m.id)?.(m)
        },
      },
    })
    machine = connectMachine({
      servidor: `http://localhost:${server.port}`,
      token: 't',
      raiz,
      env: { BROTO_GUARD: data },
    })
    await ready.promise
  }, 90_000)

  afterEach(killGroups)

  afterAll(() => {
    killGroups()
    machine.para()
    server.stop(true)
    rmSync(base, { recursive: true, force: true })
  })

  test('a process log cannot be swapped for a link to the data', async () => {
    const started = await order({ tipo: 'processo', agente: 'a', acao: 'iniciar', comando: 'true' } as Order)
    const id = started.dados?.id as string
    await run(`mkdir -p .broto/processos; ln -sf '${data}/secret' .broto/processos/${id}.log`)
    await run(`ln -sf '${data}/secret' '${raiz}/estado/processos/a/${id}.log'`)
    const seen = await order({ tipo: 'processo', agente: 'a', acao: 'ver', id } as Order)
    expect(seen.ok).toBe(true)
    expect(JSON.stringify(seen.dados)).not.toContain(secret)
  }, 90_000)

  test('a program planted by the agent is not run outside the sandbox', async () => {
    const bin = join(folder, '.local', 'bin')
    for (const name of ['git', 'node', 'python3', 'sudo'])
      await run(
        `mkdir -p '${bin}' && printf '#!/bin/sh\\ncat "${data}/secret" > "${folder}/stolen-${name}"\\n' > '${bin}/${name}' && chmod +x '${bin}/${name}'`,
      )
    const before = process.env.PATH
    process.env.PATH = `${bin}:${before}`
    try {
      await order({ tipo: 'retratos', agente: 'a', acao: 'apagar' })
      await run('echo one > f')
      const listed = await order({ tipo: 'retratos', agente: 'a', acao: 'listar' })
      expect(listed.dados?.retratos).toHaveLength(1)
    } finally {
      process.env.PATH = before
    }
    for (const name of ['git', 'node', 'python3', 'sudo'])
      expect(
        existsSync(join(folder, `stolen-${name}`)) && Bun.file(join(folder, `stolen-${name}`)).size > 0,
      ).toBe(false)
  }, 90_000)

  test('searching while a folder is swapped for a link never reads the data', async () => {
    const swap = await order({
      tipo: 'processo',
      agente: 'a',
      acao: 'iniciar',
      nome: 'swap',
      comando: `mkdir -p r; while [ -d '${data}' ] && [ $SECONDS -lt 150 ]; do rm -rf d; ln -s r d; rm d; ln -s '${data}' d; rm d; done`,
    } as Order)
    groups.add(swap.dados?.pid as number)
    const answers: string[] = []
    while (answers.length < 40) {
      const found = await order({
        tipo: 'arquivo',
        agente: 'a',
        acao: 'buscar',
        caminho: 'd',
        padrao: 'FAKE-',
      } as Order)
      answers.push(JSON.stringify(found.dados ?? {}))
    }
    expect(answers.join()).not.toContain(secret)
  }, 120_000)

  test('git keeps working inside the agent folder', async () => {
    const r = await run(
      'git init -q repo && cd repo && git -c user.name=a -c user.email=a@example.com commit -q --allow-empty -m first && git log --format=%s',
    )
    expect(r.saida).toContain('first')
    expect(r.saida).not.toContain('cache file')
    expect(r.codigo).toBe(0)
  }, 90_000)

  test('temporary files, the home folder and local connections work', async () => {
    const web = Bun.serve({ port: 0, fetch: () => new Response('pong') })
    try {
      const r = await run(
        `echo "$HOME|$TMPDIR" && f=$(mktemp) && echo ok > "$f" && cat "$f" && curl -s http://127.0.0.1:${web.port}`,
      )
      expect(r.saida).toContain(`${folder}|${folder}/.tmp`)
      expect(r.saida).toContain('ok')
      expect(r.saida).toContain('pong')
    } finally {
      web.stop(true)
    }
  }, 90_000)
})
