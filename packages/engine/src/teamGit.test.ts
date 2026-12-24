/**
 * ADR 0062: git e gh nos comandos do agente usam o GitHub ligado ao time. Sem rede: o git só
 * responde à pergunta de credencial, nada sai daqui.
 */

import { afterAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { safeEnvironment } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { TOOLS } from './tools'
import { type Context, gitHubEnvironment } from './tools/common'

const folder = temporaryFolder('broto-git-')
afterAll(() => rmSync(folder, { recursive: true, force: true }))

const question = 'protocol=https\nhost=github.com\npath=maspdev/masp-sitef.git\n\n'

describe("git with the team's GitHub", () => {
  test('git gets the token through the helper, only for github.com', () => {
    const env = { ...safeEnvironment(process.env), HOME: folder, ...gitHubEnvironment('ghs_tokenDeTeste123') }
    const r = Bun.spawnSync(['git', 'credential', 'fill'], { env, stdin: Buffer.from(question), cwd: folder })
    const output = r.stdout.toString()
    expect(output).toContain('username=x-access-token')
    expect(output).toContain('password=ghs_tokenDeTeste123')
    // outro host: o helper não responde e, sem terminal, o git desiste
    const other = Bun.spawnSync(['git', 'credential', 'fill'], {
      env,
      stdin: Buffer.from('protocol=https\nhost=gitlab.com\n\n'),
      cwd: folder,
    })
    expect(other.stdout.toString()).not.toContain('ghs_tokenDeTeste123')
  })

  test("git@github.com becomes https and the vault key beats the team's", () => {
    const env = {
      ...safeEnvironment(process.env),
      HOME: folder,
      ...gitHubEnvironment('t1', { GH_TOKEN: 'meu' }),
    }
    const r = Bun.spawnSync(['git', 'ls-remote', '--get-url', 'git@github.com:maspdev/x.git'], {
      env,
      cwd: folder,
    })
    expect(r.stdout.toString().trim()).toBe('https://github.com/maspdev/x.git')
    expect(gitHubEnvironment('t1', { GH_TOKEN: 'meu' }).GH_TOKEN).toBeUndefined()
    expect(gitHubEnvironment('t1').GH_TOKEN).toBe('t1')
  })

  test('rodar_comando with git receives the token, and the output never shows the value', async () => {
    const db = new Db()
    const p = db.createPerson('ana@b.c', 'Ana', 'x')
    const w = db.createWorkspace('Time', p.id)
    const agent = db.createAgent(w.id, {
      nome: 'Rui',
      funcao: 'Dev',
      cor: 'bleu',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
    })
    const getRun = db.createRun({ workspaceId: w.id, agenteId: agent.id, pedido: 'x' })
    const ctx = {
      db,
      agente: agent,
      execucao: getRun,
      pasta: folder,
      avisa: () => {},
      partes: [],
      enfileira: () => {},
      credencialGit: async () => 'ghs_tokenDeTeste123',
    } as unknown as Context
    const execute = TOOLS.find((f) => f.nome === 'rodar_comando')
    const withGit = await execute?.executa(ctx, {
      comando: `HOME=${folder} printf '${question.replace(/\n/g, '\\n')}' | git credential fill`,
    })
    expect(String(withGit)).toContain('username=x-access-token')
    expect(String(withGit)).toContain('password=••••')
    expect(String(withGit)).not.toContain('ghs_tokenDeTeste123')
    // sem git no comando, o token nem entra
    const withoutGit = await execute?.executa(ctx, { comando: 'echo "[$BROTO_GITHUB_TOKEN]"' })
    expect(String(withoutGit)).toContain('[]')
    const [ev] = db.events(w.id, 10, { tipo: 'comando.' })
    expect(JSON.stringify(db.events(w.id, 10, { tipo: 'comando.' }))).not.toContain('ghs_tokenDeTeste123')
    expect(ev).toBeTruthy()
  })
})

describe('the team knows about GitHub in the terminal', () => {
  test('with the official GitHub on, the instructions say git and gh are already in; without it, nothing', async () => {
    const { Engine } = await import('./engine')
    const db = new Db()
    const p = db.createPerson('ana@b.c', 'Ana', 'x')
    const w = db.createWorkspace('Time', p.id)
    const seen: string[] = []
    const engine = new Engine({
      db,
      dataDir: folder,
      avisa: () => {},
      chave: () => undefined,
      ollamaUrl: 'http://localhost:11434',
      claudeBin: 'claude',
      provedorDe: () => ({
        async responde(request) {
          seen.push(request.sistema)
          return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
        },
      }),
    })
    const seiva = db.createAgent(w.id, {
      nome: 'Seiva',
      funcao: 'Braço direito',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
    })
    const exec = async () => {
      engine.enqueue(db.createRun({ workspaceId: w.id, agenteId: seiva.id, pedido: 'oi' }))
      await engine.idle()
      return seen.at(-1) ?? ''
    }
    expect(await exec()).not.toContain('sem chave no cofre')
    const c = db.createConnection({
      workspaceId: w.id,
      app: 'github',
      nome: 'GitHub',
      slug: 'github',
      transporte: 'http',
      url: 'https://api.githubcopilot.com/mcp/',
      args: [],
      autenticacao: 'token',
    })
    db.updateConnection(c.id, { estado: 'connected' })
    expect(await exec()).toContain('Never ask for a GitHub key for that')
    engine.encerra()
  })
})
