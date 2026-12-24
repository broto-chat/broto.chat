/** O time do Claude Code por link do GitHub: só os arquivos de .claude e o CLAUDE.md, sem rede. */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const requests: string[] = []
const fake = (async (url: string | URL | Request) => {
  const u = String(url)
  requests.push(u)
  const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status })
  if (u === 'https://api.github.com/repos/time/app') return json({ default_branch: 'main' })
  if (u === 'https://api.github.com/repos/time/app/git/trees/main?recursive=1')
    return json({
      tree: [
        { path: 'CLAUDE.md', type: 'blob' },
        { path: '.claude/agents/revisor.md', type: 'blob' },
        { path: '.claude/skills/deploy/SKILL.md', type: 'blob' },
        { path: '.env', type: 'blob' },
        { path: 'src/index.ts', type: 'blob' },
      ],
    })
  if (u === 'https://api.github.com/repos/time/cota') return json({ default_branch: 'main' })
  if (u === 'https://api.github.com/repos/time/cota/git/trees/main?recursive=1')
    return json({
      tree: ['a', 'b', 'c'].map((n) => ({ path: `.claude/agents/${n}.md`, type: 'blob' })),
    })
  if (u.endsWith('/cota/main/.claude/agents/a.md'))
    return new Response('---\nname: ana\ndescription: Faz a\n---\nFaça a.')
  if (u.includes('/cota/main/')) return new Response('', { status: 429 })
  if (u.endsWith('/main/CLAUDE.md')) return new Response('Use bun.')
  if (u.endsWith('/main/.claude/agents/revisor.md'))
    return new Response('---\nname: revisor\ndescription: Revisa PRs\n---\nRevise o diff.')
  if (u.endsWith('/main/.claude/skills/deploy/SKILL.md'))
    return new Response('---\nname: deploy\ndescription: Publica\n---\n1. Teste.')
  return json({ message: 'Not Found' }, 404)
}) as typeof fetch

const dir = temporaryFolder('broto-time-cc-')
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''
beforeAll(async () => {
  app = createApp({
    config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' }),
    db: new Db(),
    cifra: await createCipher('c'.repeat(32)),
    buscaGithub: fake,
  })
  const r = await app.app.request('http://localhost/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Ana', email: 'ana@cc.test', senha: 'senha-bem-longa-1' }),
  })
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const request = (path: string, body: unknown) =>
  app.app.request(`http://localhost/api/w/${ws}${path}`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

test('reads only what is from Claude Code, and the package goes through the team preview', async () => {
  const r = await request('/team/claude-code/github', { url: 'https://github.com/time/app' })
  expect(r.status).toBe(200)
  const { pacote } = (await r.json()) as {
    pacote: { agentes: { nome: string }[]; habilidades: unknown[]; memorias: unknown[] }
  }
  expect(pacote.agentes.map((a) => a.nome)).toEqual(['Revisor'])
  expect(pacote.habilidades.length).toBe(1)
  expect(pacote.memorias.length).toBe(1)
  expect(requests.some((p) => p.endsWith('/.env') || p.endsWith('/src/index.ts'))).toBe(false)

  const p = await request('/team/preview', { arquivo: pacote })
  expect(p.status).toBe(200)
  const preview = (await p.json()) as { itens: { tipo: string; acao: string }[] }
  expect(
    preview.itens
      .filter((i) => i.acao === 'criar')
      .map((i) => i.tipo)
      .sort(),
  ).toEqual(['agente', 'habilidade', 'memoria'])

  expect((await request('/team/claude-code/github', { url: 'https://exemplo.com/x/y' })).status).toBe(400)
})

test('the preview carries only the start of the instructions and CLAUDE.md', async () => {
  const r = await request('/team/claude-code/github', { url: 'https://github.com/time/app' })
  const { pacote } = (await r.json()) as {
    pacote: { agentes: { instrucoes: string }[]; memorias: { texto: string }[] }
  }
  const long = 'palavra '.repeat(2000)
  for (const a of pacote.agentes) a.instrucoes = long
  for (const m of pacote.memorias) m.texto = long
  const p = await request('/team/preview', { arquivo: pacote })
  const preview = (await p.json()) as {
    pacote: { agentes: { instrucoes: string }[]; memorias: { texto: string }[] }
  }
  expect((preview.pacote.agentes[0]?.instrucoes ?? '').length).toBeLessThan(400)
  expect((preview.pacote.memorias[0]?.texto ?? '').length).toBeLessThan(400)
  expect(preview.pacote.agentes[0]?.instrucoes?.endsWith('…')).toBe(true)
})

test('GitHub quota exhausted midway: returns what it read and warns', async () => {
  const r = await request('/team/claude-code/github', { url: 'https://github.com/time/cota' })
  expect(r.status).toBe(200)
  const j = (await r.json()) as { pacote: { agentes: { nome: string }[] }; cota: boolean; lidos: number }
  expect(j.cota).toBe(true)
  expect(j.lidos).toBe(1)
  expect(j.pacote.agentes.map((a) => a.nome)).toEqual(['Ana'])
})

test('quota exhausted before reading any file: clear error', async () => {
  const r = await request('/team/claude-code/github', {
    url: 'https://github.com/time/cota/blob/main/.claude/agents/b.md',
  })
  expect(r.status).toBe(502)
  expect(((await r.json()) as { erro?: string; error?: string }).erro ?? '').toContain('limitou')
})
