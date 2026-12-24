import { afterAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db, publicaCartao } from '@broto/db'
import { validateCard } from '@broto/types'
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
  const dir = temporaryFolder('broto-cartao-')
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

const table = (extra: Record<string, unknown> = {}) => ({
  tipo: 'tabela',
  titulo: 'Vendas',
  colunas: ['Month', 'Valor'],
  linhas: [['maio', '10']],
  ...extra,
})

describe('native card: schema (ADR 0032)', () => {
  test('type outside the catalog, limits and version', () => {
    expect(validateCard({ tipo: 'html', titulo: 'x' }, 'calculado').ok).toBe(false)
    expect(validateCard(table({ colunas: Array(9).fill('a') }), 'calculado').ok).toBe(false)
    expect(validateCard(table({ linhas: Array(51).fill(['a', 'b']) }), 'calculado').ok).toBe(false)
    expect(validateCard(table({ v: 2 }), 'calculado').ok).toBe(false)
    expect(validateCard(table({ linhas: [['x'.repeat(5000), 'b']] }), 'calculado').ok).toBe(true)
    const large = validateCard(
      table({ linhas: Array(50).fill(['a', 'b']), extra: 'x'.repeat(70_000) }),
      'calculado',
    )
    expect(large.ok).toBe(false)
    const actions = Array(9).fill({ acao: 'ver_na_tela', rotulo: 'Ver', alvo: '/x' })
    expect(validateCard(table({ acoes: actions }), 'calculado').ok).toBe(false)
  })
  test('cell cut at 500, HTML and script stay as text, unknown field disappears', () => {
    const r = validateCard(
      table({ linhas: [['ab '.repeat(300), '<script>alert(1)</script>']], estilo: 'color:red' }),
      'calculado',
    )
    if (!r.ok || r.cartao.tipo !== 'tabela') throw new Error('esperava tabela')
    expect(r.cartao.linhas[0]?.[0]?.length).toBe(500)
    expect(r.cartao.linhas[0]?.[1]).toBe('<script>alert(1)</script>')
    expect('estilo' in r.cartao).toBe(false)
  })
  test('model origin is ignored and secret is hidden', () => {
    const r = validateCard(
      table({ origem: 'pessoa', linhas: [[`sk-${'x'.repeat(30)}`, '4111 1111 1111 1111']] }),
      'exemplo',
    )
    if (!r.ok || r.cartao.tipo !== 'tabela') throw new Error('esperava tabela')
    expect(r.cartao.origem).toBe('exemplo')
    expect(r.cartao.linhas[0]).toEqual(['[oculto]', '[oculto]'])
  })
  test('actions: only the fixed set, safe address, server ids', () => {
    const bad = [
      { acao: 'rodar', rotulo: 'x', alvo: 'rm -rf' },
      { acao: 'abrir', rotulo: 'x', alvo: 'javascript:alert(1)' },
      { acao: 'abrir', rotulo: 'x', alvo: 'http://exemplo.com' },
      { acao: 'abrir', rotulo: 'x', alvo: '//exemplo.com' },
      { acao: 'abrir', rotulo: 'x', alvo: 'https://u:s@exemplo.com' },
      { acao: 'ver_na_tela', rotulo: 'x', alvo: 'https://exemplo.com' },
    ]
    for (const a of bad) expect(validateCard(table({ acoes: [a] }), 'calculado').ok).toBe(false)
    const ok = validateCard(
      table({
        acoes: [{ acaoId: 'forjado', acao: 'abrir', rotulo: 'Abrir', alvo: 'https://exemplo.com/a' }],
      }),
      'calculado',
      () => 'id-1',
    )
    if (!ok.ok) throw new Error('esperava ok')
    expect(ok.cartao.acoes[0]?.acaoId).toBe('id-1')
  })
})

describe('native card: server', () => {
  const prepare = async () => {
    const s_ = await boot()
    const s = s_
    const line = s_.db.sql
      .query("SELECT conversation_id FROM participants WHERE type = 'agent' LIMIT 1")
      .get() as {
      conversation_id: string
    }
    const conversation = { id: line.conversation_id }
    const part = s_.db.participants(conversation.id)
    const agent = { id: part.find((x) => x.tipo === 'agent')?.id as string }
    const personId = part.find((x) => x.tipo === 'person')?.id as string
    const open = (raw: unknown, owner = personId) =>
      publicaCartao(s.db, {
        workspaceId: s.ws,
        conversaId: conversation.id,
        agenteId: agent.id,
        pessoaId: owner,
        bruto: raw,
        origem: 'buscado',
      })
    return { ...s, conv: conversation, publica: open }
  }
  const actions = [
    { acao: 'abrir', rotulo: 'Abrir', alvo: 'https://exemplo.com/a' },
    { acao: 'aprovar', rotulo: 'Aprovar', alvo: 'apr-1' },
  ]

  test('publishes, repeats the action without double effect and leaves a trail without content', async () => {
    const s = await prepare()
    const r = s.publica(table({ acoes: actions }))
    if (!r.ok) throw new Error('expected card')
    expect(r.mensagem.partes[0]).toMatchObject({ tipo: 'card', cartaoId: r.cartao.id })
    const open = r.cartao.cartao.acoes[0]?.acaoId
    const a1 = await s.pede('POST', `/cards/${r.cartao.id}/action`, { acaoId: open })
    const a2 = await s.pede('POST', `/cards/${r.cartao.id}/action`, { acaoId: open })
    expect(a1.dados).toMatchObject({ acao: 'abrir', abrir: 'https://exemplo.com/a', repetida: false })
    expect(a2.dados).toMatchObject({ abrir: 'https://exemplo.com/a', repetida: true })
    const ev = s.db.events(s.ws, 200).filter((e) => e.tipo.startsWith('cartao.'))
    expect(ev.filter((e) => e.tipo === 'cartao.acao')).toHaveLength(1)
    expect(JSON.stringify(ev)).not.toContain('Vendas')
  })

  test('approving forwards, resolves the card and refuses other actions; forged id and nonexistent card give 404', async () => {
    const s = await prepare()
    const r = s.publica(table({ acoes: actions }))
    if (!r.ok) throw new Error('expected card')
    const [open, approve] = r.cartao.cartao.acoes
    const x = await s.pede('POST', `/cards/${r.cartao.id}/action`, { acaoId: approve?.acaoId })
    expect(x.dados).toMatchObject({ acao: 'aprovar', encaminhado: 'aprovacao' })
    expect((await s.pede('POST', `/cards/${r.cartao.id}/action`, { acaoId: open?.acaoId })).status).toBe(409)
    expect((await s.pede('POST', `/cards/${r.cartao.id}/action`, { acaoId: 'inventado' })).status).toBe(404)
    expect((await s.pede('POST', '/cards/nao-existe/action', { acaoId: 'x' })).status).toBe(404)
  })

  test('expired card refuses and invalid becomes text with a notice', async () => {
    const s = await prepare()
    const r = s.publica(table({ acoes: actions }))
    if (!r.ok) throw new Error('expected card')
    s.db.sql.run('UPDATE cards SET expires_at = 1 WHERE id = ?', [r.cartao.id])
    const t = await s.pede('POST', `/cards/${r.cartao.id}/action`, {
      acaoId: r.cartao.cartao.acoes[0]?.acaoId,
    })
    expect(t.status).toBe(409)
    const bad = s.publica({ tipo: 'iframe', titulo: 'Conteudo do cartao ruim' })
    expect(bad.ok).toBe(false)
    expect(bad.mensagem.partes).toEqual([])
    expect(bad.mensagem.texto).toContain('text only')
    const rejected = s.db.events(s.ws, 200).filter((e) => e.tipo === 'cartao.recusado')
    expect(rejected).toHaveLength(1)
    expect(JSON.stringify(rejected)).not.toContain('Conteudo do cartao ruim')
  })

  test('only the person who owns the conversation acts on the card; another workspace person gets 404', async () => {
    const s = await prepare()
    const r = s.publica(table({ acoes: actions }), 'outra-pessoa')
    if (!r.ok) throw new Error('expected card')
    const x = await s.pede('POST', `/cards/${r.cartao.id}/action`, {
      acaoId: r.cartao.cartao.acoes[1]?.acaoId,
    })
    expect(x.status).toBe(404)
    expect(s.db.card(r.cartao.id)?.estado).toBe('open')
    expect(s.db.events(s.ws, 200).some((e) => e.tipo === 'cartao.acao')).toBe(false)
  })

  test('card from another workspace is 404', async () => {
    const a = await prepare()
    const b = await prepare()
    const r = a.publica(table({ acoes: actions }))
    if (!r.ok) throw new Error('expected card')
    const x = await b.pede('POST', `/cards/${r.cartao.id}/action`, {
      acaoId: r.cartao.cartao.acoes[0]?.acaoId,
    })
    expect(x.status).toBe(404)
    expect((await b.pede('GET', `/cards/${r.cartao.id}`)).status).toBe(404)
  })
})
