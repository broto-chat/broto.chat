import { afterAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dirs: string[] = []
const apps: ReturnType<typeof createApp>[] = []
afterAll(() => {
  for (const a of apps) a.encerra()
  for (const d of dirs) rmSync(d, { recursive: true, force: true })
})

const boot = async (open = 'http://localhost:3000') => {
  const dir = temporaryFolder('broto-gravacao-')
  dirs.push(dir)
  const db = new Db()
  const a = createApp({
    config: config({
      DATA_DIR: dir,
      PUBLIC_URL: open,
      CADASTRO_ABERTO: 'true',
      OLLAMA_URL: 'http://127.0.0.1:1',
    }),
    db,
    cifra: await createCipher('c'.repeat(32)),
  })
  apps.push(a)
  const r = await a.app.request('/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: open },
    body: JSON.stringify({ nome: 'Pessoa Teste', email: 'p@exemplo.com', senha: 'senha-bem-longa-1' }),
  })
  const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] as string
  const { workspaces } = (await r.json()) as { workspaces: { id: string }[] }
  const ws = workspaces[0]?.id as string
  const request = async (method: string, path: string, body?: unknown) => {
    const x = await a.app.request(`/api/w/${ws}${path}`, {
      method: method,
      headers: { 'content-type': 'application/json', cookie, origin: open },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: x.status, dados: (await x.json().catch(() => null)) as any }
  }
  return { pede: request, db, ws }
}

const steps = [
  { tipo: 'abrir', alvo: 'https://exemplo.com/login' },
  { tipo: 'digitar', alvo: 'Senha', valor: 'hunter2hunter2', campo: 'password' },
  { tipo: 'digitar', alvo: 'Busca', valor: 'report' },
]

describe('gravar tarefa (ADR 0031)', () => {
  test('filters secrets, approves as a proposal, deletes the raw and only activates after review', async () => {
    const s = await boot()
    const c = await s.pede('POST', '/recordings', { titulo: 'Report', passos: steps })
    expect(c.status).toBe(201)
    expect(JSON.stringify(c.dados)).not.toContain('hunter2')
    expect(c.dados.passos[1]).toMatchObject({ valor: '[oculto]', sensivel: true })
    const a = await s.pede('POST', `/recordings/${c.dados.id}/approve`, { nome: 'relatorio-gravado' })
    expect(a.status).toBe(201)
    expect(a.dados).toMatchObject({ estado: 'proposed', versao: 1 })
    expect(a.dados.instrucao).not.toContain('hunter2')
    expect((await s.pede('GET', `/recordings/${c.dados.id}`)).status).toBe(404)
    // proposta não vale para agente nenhum
    expect(s.db.skillByName(s.ws, 'relatorio-gravado')).toBeNull()
    expect(s.db.skills(s.ws).some((h) => h.nome === 'relatorio-gravado')).toBe(false)
    const { lida } = (await s.pede('GET', `/skills/${a.dados.id}/review`)).dados
    const at = await s.pede('POST', `/skills/${a.dados.id}/activate`, { confirmo: true, lida })
    expect(at.dados.estado).toBe('active')
    expect(s.db.skillByName(s.ws, 'relatorio-gravado')).not.toBeNull()
    const types = s.db.events(s.ws, 50).map((e) => e.tipo)
    expect(types).toEqual(
      expect.arrayContaining(['gravacao.criada', 'gravacao.aprovada', 'habilidade.ativada']),
    )
  })

  test('discarding deletes and leaves a trail without content; expires in 24 hours', async () => {
    const s = await boot()
    const c = await s.pede('POST', '/recordings', { titulo: 'X', passos: steps })
    expect((await s.pede('DELETE', `/recordings/${c.dados.id}`)).status).toBe(200)
    expect(s.db.recording(c.dados.id)).toBeNull()
    const ev = s.db.events(s.ws, 50).find((e) => e.tipo === 'gravacao.descartada')
    expect(JSON.stringify(ev)).not.toContain('report')
    const d = await s.pede('POST', '/recordings', { titulo: 'Y', passos: steps })
    expect(s.db.expireRecordings(Date.now() + 24 * 3600 * 1000 + 1).length).toBe(1)
    expect(s.db.recording(d.dados.id)).toBeNull()
  })

  test('remote server does not record', async () => {
    const s = await boot('https://mac.tailnet.ts.net')
    expect((await s.pede('POST', '/recordings', { titulo: 'X', passos: steps })).status).toBe(403)
  })
})
