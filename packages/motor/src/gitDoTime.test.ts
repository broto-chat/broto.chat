/**
 * ADR 0062: git e gh nos comandos do agente usam o GitHub ligado ao time. Sem rede: o git só
 * responde à pergunta de credencial, nada sai daqui.
 */

import { afterAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Banco } from '@broto/db'
import { safeEnvironment } from '@broto/tipos'
import { temporaryFolder } from '@broto/tipos/temporary'
import { FERRAMENTAS } from './ferramentas'
import { ambienteGitHub, type Contexto } from './ferramentas/comum'

const pasta = temporaryFolder('broto-git-')
afterAll(() => rmSync(pasta, { recursive: true, force: true }))

const pergunta = 'protocol=https\nhost=github.com\npath=maspdev/masp-sitef.git\n\n'

describe("git with the team's GitHub", () => {
  test('git gets the token through the helper, only for github.com', () => {
    const env = { ...safeEnvironment(process.env), HOME: pasta, ...ambienteGitHub('ghs_tokenDeTeste123') }
    const r = Bun.spawnSync(['git', 'credential', 'fill'], { env, stdin: Buffer.from(pergunta), cwd: pasta })
    const saida = r.stdout.toString()
    expect(saida).toContain('username=x-access-token')
    expect(saida).toContain('password=ghs_tokenDeTeste123')
    // outro host: o helper não responde e, sem terminal, o git desiste
    const outro = Bun.spawnSync(['git', 'credential', 'fill'], {
      env,
      stdin: Buffer.from('protocol=https\nhost=gitlab.com\n\n'),
      cwd: pasta,
    })
    expect(outro.stdout.toString()).not.toContain('ghs_tokenDeTeste123')
  })

  test("git@github.com becomes https and the vault key beats the team's", () => {
    const env = { ...safeEnvironment(process.env), HOME: pasta, ...ambienteGitHub('t1', { GH_TOKEN: 'meu' }) }
    const r = Bun.spawnSync(['git', 'ls-remote', '--get-url', 'git@github.com:maspdev/x.git'], {
      env,
      cwd: pasta,
    })
    expect(r.stdout.toString().trim()).toBe('https://github.com/maspdev/x.git')
    expect(ambienteGitHub('t1', { GH_TOKEN: 'meu' }).GH_TOKEN).toBeUndefined()
    expect(ambienteGitHub('t1').GH_TOKEN).toBe('t1')
  })

  test('rodar_comando with git receives the token, and the output never shows the value', async () => {
    const db = new Banco()
    const p = db.criaPessoa('ana@b.c', 'Ana', 'x')
    const w = db.criaWorkspace('Time', p.id)
    const agente = db.criaAgente(w.id, {
      nome: 'Rui',
      funcao: 'Dev',
      cor: 'bleu',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
    })
    const execucao = db.criaExecucao({ workspaceId: w.id, agenteId: agente.id, pedido: 'x' })
    const ctx = {
      db,
      agente,
      execucao,
      pasta,
      avisa: () => {},
      partes: [],
      enfileira: () => {},
      credencialGit: async () => 'ghs_tokenDeTeste123',
    } as unknown as Contexto
    const rodar = FERRAMENTAS.find((f) => f.nome === 'rodar_comando')
    const comGit = await rodar?.executa(ctx, {
      comando: `HOME=${pasta} printf '${pergunta.replace(/\n/g, '\\n')}' | git credential fill`,
    })
    expect(String(comGit)).toContain('username=x-access-token')
    expect(String(comGit)).toContain('password=••••')
    expect(String(comGit)).not.toContain('ghs_tokenDeTeste123')
    // sem git no comando, o token nem entra
    const semGit = await rodar?.executa(ctx, { comando: 'echo "[$BROTO_GITHUB_TOKEN]"' })
    expect(String(semGit)).toContain('[]')
    const [ev] = db.eventos(w.id, 10, { tipo: 'comando.' })
    expect(JSON.stringify(db.eventos(w.id, 10, { tipo: 'comando.' }))).not.toContain('ghs_tokenDeTeste123')
    expect(ev).toBeTruthy()
  })
})

describe('the team knows about GitHub in the terminal', () => {
  test('with the official GitHub on, the instructions say git and gh are already in; without it, nothing', async () => {
    const { Motor } = await import('./motor')
    const db = new Banco()
    const p = db.criaPessoa('ana@b.c', 'Ana', 'x')
    const w = db.criaWorkspace('Time', p.id)
    const vistos: string[] = []
    const motor = new Motor({
      db,
      dataDir: pasta,
      avisa: () => {},
      chave: () => undefined,
      ollamaUrl: 'http://localhost:11434',
      claudeBin: 'claude',
      provedorDe: () => ({
        async responde(pedido) {
          vistos.push(pedido.sistema)
          return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
        },
      }),
    })
    const seiva = db.criaAgente(w.id, {
      nome: 'Seiva',
      funcao: 'Braço direito',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
    })
    const roda = async () => {
      motor.enfileira(db.criaExecucao({ workspaceId: w.id, agenteId: seiva.id, pedido: 'oi' }))
      await motor.ocioso()
      return vistos.at(-1) ?? ''
    }
    expect(await roda()).not.toContain('sem chave no cofre')
    const c = db.criaConexao({
      workspaceId: w.id,
      app: 'github',
      nome: 'GitHub',
      slug: 'github',
      transporte: 'http',
      url: 'https://api.githubcopilot.com/mcp/',
      args: [],
      autenticacao: 'token',
    })
    db.atualizaConexao(c.id, { estado: 'connected' })
    expect(await roda()).toContain('Never ask for a GitHub key for that')
    motor.encerra()
  })
})
