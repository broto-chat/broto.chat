import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { applyModel, DEFAULT_BRAIN_RULES } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-cerebro-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof createApp>
const database = new Db()

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('z'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const browser = () => {
  let cookie = ''
  return async (method: string, path: string, body?: unknown): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(path, {
      method: method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const type = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: type.includes('json') ? await r.json() : await r.text() }
  }
}

const eu = browser()
let ws = ''

describe('brain', () => {
  test('person writes a note with a type; secret does not get in', async () => {
    const r = await eu('POST', '/api/account/signup', {
      nome: 'Rita',
      email: 'rita@cb.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const n = await eu('POST', `/api/w/${ws}/wiki`, {
      titulo: 'Aprovação de pedidos',
      tipo: 'regra',
      resumo: 'Pedido acima de R$ 500 passa pelo financeiro',
      corpo: '## Regra\n\nAcima de R$ 500, o financeiro aprova.',
      tags: ['financeiro'],
    })
    expect(n.status).toBe(201)
    expect(n.dados.tipo).toBe('regra')
    const bad = await eu('POST', `/api/w/${ws}/wiki`, { titulo: 'Acesso', corpo: 'senha: superSecreta123' })
    expect(bad.status).toBe(400)
    expect(bad.dados.erro).toContain('password')
    const search = (await eu('GET', `/api/w/${ws}/brain/search?q=financeiro aprova`)).dados
    expect(search[0].id).toBe(n.dados.id)
  })

  test('agent suggestion: accept counts, dismiss disappears', async () => {
    const w = database.workspace(ws)
    if (!w) throw new Error('sem workspace')
    const s = database.createPage({
      workspaceId: ws,
      slug: 'desconto',
      titulo: 'Desconto',
      tipo: 'regra',
      resumo: 'Up to 10%',
      corpo: '## Regra\n\n10%',
      estado: 'suggested',
      autorTipo: 'agent',
      autorId: null,
    })
    expect((await eu('POST', `/api/w/${ws}/wiki/${s.id}/review`, { acao: 'aceitar' })).dados.estado).toBe(
      'active',
    )
    const n = database.pageBySlug(ws, 'aprovacao-de-pedidos')
    database.updatePage(n?.id ?? '', {
      proposta: {
        titulo: 'Approval',
        resumo: 'novo',
        corpo: 'novo corpo',
        motivo: 'mudou',
        agenteId: 'x',
        em: 1,
      },
      editorTipo: 'person',
      editorId: null,
    })
    const ok = await eu('POST', `/api/w/${ws}/wiki/${n?.id}/review`, { acao: 'aceitar' })
    expect(ok.dados.corpo).toBe('novo corpo')
    expect(ok.dados.proposta).toBeNull()
    const health = (await eu('GET', `/api/w/${ws}/brain/health`)).dados
    expect(health.total).toBe(2)
  })

  test('rules: apply the development model and forbid a word', async () => {
    const r = { ...applyModel(DEFAULT_BRAIN_RULES, 'desenvolvimento'), nuncaGuardar: ['salário'] }
    expect((await eu('PATCH', `/api/w/${ws}`, { ajustes: { cerebro: r } })).status).toBe(200)
    const bad = await eu('POST', `/api/w/${ws}/wiki`, { titulo: 'Salário do time', corpo: 'x' })
    expect(bad.status).toBe(400)
    expect(database.workspace(ws)?.ajustes.cerebro.tipos.some((t) => t.id === 'adr')).toBe(true)
  })

  test('export to Markdown and import back (Obsidian)', async () => {
    const ex = (await eu('GET', `/api/w/${ws}/brain/export`)).dados
    expect(ex.arquivos.length).toBe(2)
    expect(ex.arquivos[0].conteudo).toStartWith('---\ntitle:')
    const im = await eu('POST', `/api/w/${ws}/brain/import`, {
      arquivos: [
        { caminho: 'Runbook/deploy.md', conteudo: '# Deploy\n\n## Passo a passo\n\n1. testes' },
        { caminho: 'Regra/segredo.md', conteudo: 'token ghp_abcdefghijklmnopqrstuvwxyz123456' },
        { caminho: ex.arquivos[0].caminho, conteudo: ex.arquivos[0].conteudo },
      ],
    })
    expect(im.dados).toMatchObject({ criadas: 1, atualizadas: 1 })
    expect(im.dados.recusadas.length).toBe(1)
    expect(database.pageBySlug(ws, 'deploy')?.tipo).toBe('runbook')
  })

  test('team rule: the person always marks and the markdown carries it along', async () => {
    const n = await eu('POST', `/api/w/${ws}/wiki`, {
      titulo: 'Commits',
      corpo: 'Formato tipo(escopo).',
      sempre: true,
    })
    expect(n.status).toBe(201)
    expect(n.dados.sempre).toBe(true)
    const take = await eu('PATCH', `/api/w/${ws}/wiki/${n.dados.id}`, { sempre: false })
    expect(take.dados.sempre).toBe(false)
    const rollback = await eu('PATCH', `/api/w/${ws}/wiki/${n.dados.id}`, { sempre: true })
    expect(rollback.dados.sempre).toBe(true)
    const ex = (await eu('GET', `/api/w/${ws}/brain/export`)).dados
    const md = ex.arquivos.find((a: { caminho: string }) => a.caminho.endsWith('/commits.md'))
    expect(md.conteudo).toContain('always: true')
  })
})
