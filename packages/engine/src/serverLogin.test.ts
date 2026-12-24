import { afterEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { chmodSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import type { AccountChoice } from './accounts'
import { Engine } from './engine'
import type { RequestRecord } from './history'

setDefaultTimeout(30_000)

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

function prepare(choice?: () => AccountChoice) {
  const dataDir = temporaryFolder('broto-login-')
  folders.push(dataDir)
  const ran = join(dataDir, 'ran')
  const bin = join(dataDir, 'cli.sh')
  writeFileSync(bin, `#!/bin/sh\ncat >/dev/null\nenv > '${ran}'\necho '{"result":"ok"}'\n`)
  chmodSync(bin, 0o755)
  const db = new Db()
  const owner = db.createPerson('owner@x.com', 'Owner', 'x')
  const other = db.createPerson('other@x.com', 'Other', 'x')
  const own = db.createWorkspace('Own', owner.id)
  const outside = db.createWorkspace('Outside', other.id)
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: bin,
    codexBin: bin,
    ...(choice ? { contas: { contaPara: choice } } : {}),
  })
  const ask = (ws: string, provedor: 'claude-code' | 'codex') => {
    const agent = db.createAgent(ws, {
      nome: 'Teo',
      funcao: '',
      cor: 'turquoise',
      instrucoes: '',
      provedor,
      modelo: 'default',
    })
    const request: RequestRecord = {
      sistema: '',
      turnos: [{ papel: 'usuario', texto: 'hi' }],
      ferramentas: [],
      modelo: 'default',
      esforco: 'medium',
      pasta: dataDir,
    }
    return engine.provider(agent).responde(request)
  }
  return {
    own: own.id,
    outside: outside.id,
    ask,
    ran: () => existsSync(ran),
    env: () => readFileSync(ran, 'utf8'),
  }
}

describe.skipIf(process.platform === 'win32')('local AI login of the server', () => {
  for (const provider of ['claude-code', 'codex'] as const) {
    for (const [label, choice] of [
      ['without account options', undefined],
      ['with no connected account', (): AccountChoice => ({ tipo: 'nenhuma' })],
    ] as const) {
      test(`${provider} ${label}: only the server owner's team uses it`, async () => {
        const x = prepare(choice)
        await expect(x.ask(x.outside, provider)).rejects.toMatchObject({ codigo: 'sem_conta' })
        expect(x.ran()).toBe(false)
        await x.ask(x.own, provider)
        expect(x.ran()).toBe(true)
      })
    }
  }

  test('a team with its own account still uses it', async () => {
    const x = prepare(() => ({ tipo: 'conta', id: 'c1', apelido: 'c1', chave: '', pasta: '/tmp' }))
    await x.ask(x.outside, 'claude-code')
    expect(x.ran()).toBe(true)
  })

  for (const provider of ['claude-code', 'codex'] as const) {
    test(`${provider} with its own account: the server's AI keys stay out of another team's run`, async () => {
      const x = prepare(() => ({ tipo: 'conta', id: 'c1', apelido: 'c1', chave: '', pasta: '/tmp' }))
      const names = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'VOZ_API_KEY']
      const before = names.map((n) => [n, process.env[n]] as const)
      for (const n of names) process.env[n] = 'from-server'
      try {
        await x.ask(x.outside, provider)
        expect(x.env()).not.toContain('from-server')
      } finally {
        for (const [n, v] of before)
          if (v === undefined) delete process.env[n]
          else process.env[n] = v
      }
    })
  }
})
