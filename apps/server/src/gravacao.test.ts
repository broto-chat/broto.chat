import { afterAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dirs: string[] = []
const apps: ReturnType<typeof criaApp>[] = []
afterAll(() => {
  for (const a of apps) a.encerra()
  for (const d of dirs) rmSync(d, { recursive: true, force: true })
})

const sobe = async (publica = 'http://localhost:3000') => {
  const dir = pastaTemporaria('broto-gravacao-')
  dirs.push(dir)
  const db = new Banco()
  const a = criaApp({
    config: config({
      DATA_DIR: dir,
      PUBLIC_URL: publica,
      CADASTRO_ABERTO: 'true',
      OLLAMA_URL: 'http://127.0.0.1:1',
    }),
    db,
    cifra: await criaCifra('c'.repeat(32)),
  })
  apps.push(a)
  const r = await a.app.request('/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: publica },
    body: JSON.stringify({ nome: 'Pessoa Teste', email: 'p@exemplo.com', senha: 'senha-bem-longa-1' }),
  })
  const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] as string
  const { workspaces } = (await r.json()) as { workspaces: { id: string }[] }
  const ws = workspaces[0]?.id as string
  const pede = async (metodo: string, caminho: string, corpo?: unknown) => {
    const x = await a.app.request(`/api/w/${ws}${caminho}`, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie, origin: publica },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    })
    return { status: x.status, dados: (await x.json().catch(() => null)) as any }
  }
  return { pede, db, ws }
}

const passos = [
  { tipo: 'abrir', alvo: 'https://exemplo.com/login' },
  { tipo: 'digitar', alvo: 'Senha', valor: 'hunter2hunter2', campo: 'password' },
  { tipo: 'digitar', alvo: 'Busca', valor: 'report' },
]

describe('gravar tarefa (ADR 0031)', () => {
  test('filters secrets, approves as a proposal, deletes the raw and only activates after review', async () => {
    const s = await sobe()
    const c = await s.pede('POST', '/recordings', { titulo: 'Report', passos })
    expect(c.status).toBe(201)
    expect(JSON.stringify(c.dados)).not.toContain('hunter2')
    expect(c.dados.passos[1]).toMatchObject({ valor: '[oculto]', sensivel: true })
    const a = await s.pede('POST', `/recordings/${c.dados.id}/approve`, { nome: 'relatorio-gravado' })
    expect(a.status).toBe(201)
    expect(a.dados).toMatchObject({ estado: 'proposed', versao: 1 })
    expect(a.dados.instrucao).not.toContain('hunter2')
    expect((await s.pede('GET', `/recordings/${c.dados.id}`)).status).toBe(404)
    // proposta não vale para agente nenhum
    expect(s.db.habilidadePorNome(s.ws, 'relatorio-gravado')).toBeNull()
    expect(s.db.habilidades(s.ws).some((h) => h.nome === 'relatorio-gravado')).toBe(false)
    const at = await s.pede('POST', `/skills/${a.dados.id}/activate`)
    expect(at.dados.estado).toBe('active')
    expect(s.db.habilidadePorNome(s.ws, 'relatorio-gravado')).not.toBeNull()
    const tipos = s.db.eventos(s.ws, 50).map((e) => e.tipo)
    expect(tipos).toEqual(
      expect.arrayContaining(['gravacao.criada', 'gravacao.aprovada', 'habilidade.ativada']),
    )
  })

  test('discarding deletes and leaves a trail without content; expires in 24 hours', async () => {
    const s = await sobe()
    const c = await s.pede('POST', '/recordings', { titulo: 'X', passos })
    expect((await s.pede('DELETE', `/recordings/${c.dados.id}`)).status).toBe(200)
    expect(s.db.gravacao(c.dados.id)).toBeNull()
    const ev = s.db.eventos(s.ws, 50).find((e) => e.tipo === 'gravacao.descartada')
    expect(JSON.stringify(ev)).not.toContain('report')
    const d = await s.pede('POST', '/recordings', { titulo: 'Y', passos })
    expect(s.db.expiraGravacoes(Date.now() + 24 * 3600 * 1000 + 1).length).toBe(1)
    expect(s.db.gravacao(d.dados.id)).toBeNull()
  })

  test('remote server does not record', async () => {
    const s = await sobe('https://mac.tailnet.ts.net')
    expect((await s.pede('POST', '/recordings', { titulo: 'X', passos })).status).toBe(403)
  })
})
