import { describe, expect, test } from 'bun:test'
import { type Approval, readNotchInput, writeNotch } from '@broto/types'
import { appOnly, NotchServer, notchRequest, type Search } from './notchServer'

/** The card, or the test fails: no `!` in the middle. */
function card(a: Approval, nome = 'Lia') {
  const p = notchRequest(a, nome)
  if (!p) throw new Error('no card')
  return p
}

const approval = (x: Partial<Approval> = {}): Approval => ({
  id: 'ap_1',
  versao: 'abcdef0123456789',
  workspaceId: 'ws_1',
  execucaoId: 'ex_1',
  agenteId: 'ag_1',
  conversaId: null,
  ferramenta: 'email_enviar',
  argumentos: { para: 'ana@example.com', senha: 'never-in-notch' },
  titulo: 'Send the email to Ana',
  resumo: 'detail that only the app shows',
  risco: 'low',
  motivo: 'regra',
  liberavel: true,
  estado: 'pending',
  decididaPor: null,
  decididaEm: null,
  criadoEm: 1,
  ...x,
})

describe('notch card from the request (#504)', () => {
  test('carries only id, version, agent, title and risk: never the arguments', () => {
    const p = card(approval())
    expect(p).toEqual({
      id: 'ap_1',
      versao: 'abcdef0123456789',
      agente: 'Lia',
      texto: 'Send the email to Ana',
      risco: 'baixo',
      tipo: 'aprovacao',
    })
    const line = writeNotch({ v: 1, tipo: 'pedidos', lista: [p] })
    expect(line).not.toContain('never-in-notch')
    expect(line).not.toContain('ana@example.com')
    expect(readNotchInput(line.trim()).ok).toBe(true)
  })

  test.each([
    ['high risk', { risco: 'high' as const }],
    ['action that cannot be undone', { irreversivel: true }],
    ['vault', { ferramenta: 'cofre_digitar' }],
    ['ask for a secret', { ferramenta: 'cofre_pedir' }],
    ['terminal command', { ferramenta: 'rodar_comando', risco: 'medium' as const }],
    ['no version', { versao: undefined }],
  ])('%s: only opens the app', (_, x) => {
    expect(appOnly(approval(x))).toBe(true)
    const p = card(approval(x))
    expect(p.risco).toBe('alto')
    expect(readNotchInput(writeNotch({ v: 1, tipo: 'pedidos', lista: [p] }).trim()).ok).toBe(true)
  })

  test('ordinary low and medium risk keep Allow', () => {
    expect(appOnly(approval())).toBe(false)
    expect(notchRequest(approval({ risco: 'medium' }), 'Lia')?.risco).toBe('medio')
  })

  test('a multi-line title becomes one line, cut at the limit', () => {
    const p = card(approval({ titulo: `Line 1\nLine\t2 ${'x'.repeat(400)}` }))
    expect(p.texto.startsWith('Line 1 Line 2 ')).toBe(true)
    expect(p.texto.length).toBe(280)
    expect(readNotchInput(writeNotch({ v: 1, tipo: 'pedidos', lista: [p] }).trim()).ok).toBe(true)
  })

  test('a request already decided or with an id outside the format does not go to the notch', () => {
    expect(notchRequest(approval({ estado: 'approved' }), 'Lia')).toBeNull()
    expect(notchRequest(approval({ id: '../x' }), 'Lia')).toBeNull()
  })
})

describe('notch server (#504)', () => {
  const build = (status: Record<string, number> = {}) => {
    const requests: { url: string; method: string; body?: unknown }[] = []
    const search: Search = async (url, init) => {
      const method = init?.method ?? 'GET'
      requests.push({ url, method, body: init?.body ? JSON.parse(init.body) : undefined })
      const path = url.replace('http://local:4310/api', '')
      const body: Record<string, unknown> = {
        '/account': { pessoa: { id: 'p_1' }, workspaces: [{ id: 'ws_1' }, { id: 'ws_2' }] },
        '/w/ws_1/approvals?estado=pending': [approval(), approval({ id: 'ap_2', risco: 'high' })],
        '/w/ws_1/agents': [{ id: 'ag_1', nome: 'Lia' }],
        '/w/ws_2/approvals?estado=pending': [approval({ id: 'ap_3', workspaceId: 'ws_2', agenteId: 'ag_9' })],
        '/w/ws_2/agents': [{ id: 'ag_9', nome: 'Max' }],
      }
      const s = status[`${method} ${path}`] ?? 200
      if (s === 0) throw new Error('offline')
      return { status: s, json: async () => body[path] ?? {} }
    }
    return { s: new NotchServer('http://local:4310/', search), pedidos: requests }
  }

  test('gathers the pending ones from all workspaces, with the agent name', async () => {
    const t = build()
    const l = await t.s.pending()
    expect(l.map((p) => [p.id, p.agente, p.risco])).toEqual([
      ['ap_1', 'Lia', 'baixo'],
      ['ap_2', 'Lia', 'alto'],
      ['ap_3', 'Max', 'baixo'],
    ])
  })

  test('decides in the request workspace, with where notch and the version seen', async () => {
    const t = build()
    await t.s.pending()
    expect(await t.s.decide('ap_3', 'approved', 'abcdef0123456789')).toBe('feita')
    expect(t.pedidos.at(-1)).toEqual({
      url: 'http://local:4310/api/w/ws_2/approvals/ap_3',
      method: 'POST',
      body: { decisao: 'approved', versao: 'abcdef0123456789', onde: 'notch', metodo: 'tap' },
    })
  })

  test('409 is changed; 401, 403, 400 and network are error', async () => {
    const t = build({
      'POST /w/ws_1/approvals/ap_1': 409,
      'POST /w/ws_2/approvals/ap_3': 403,
    })
    await t.s.pending()
    expect(await t.s.decide('ap_1', 'approved', 'v')).toBe('mudou')
    expect(await t.s.decide('ap_3', 'declined', 'v')).toBe('erro')
    for (const s of [400, 401, 500, 0]) {
      const u = build({ 'POST /w/ws_1/approvals/ap_1': s })
      await u.s.pending()
      expect(await u.s.decide('ap_1', 'approved', 'v')).toBe('erro')
    }
  })

  test('a missing or malformed version does not go to the server (avoids a 409 loop)', async () => {
    const t = build()
    await t.s.pending()
    const n = t.pedidos.length
    expect(await t.s.decide('ap_3', 'declined', 'sem-versao')).toBe('erro')
    expect(await t.s.decide('ap_3', 'declined', 'a b')).toBe('erro')
    expect(t.pedidos.length).toBe(n)
  })

  test('a request the notch does not know does not go to the server', async () => {
    const t = build()
    await t.s.pending()
    const n = t.pedidos.length
    expect(await t.s.decide('ap_x', 'approved', 'v')).toBe('mudou')
    expect(t.pedidos.length).toBe(n)
  })

  test('no session: empty list; server down: error for the caller to handle', async () => {
    const withoutSession = new NotchServer('http://x', async () => ({
      status: 200,
      json: async () => ({ pessoa: null }),
    }))
    expect(await withoutSession.pending()).toEqual([])
    const t = build({ 'GET /account': 401 })
    expect(t.s.pending()).rejects.toThrow()
  })
})

test('the request carries the hat and color of who asks, and no hat when there is none', () => {
  expect(notchRequest(approval(), 'Lia', { cor: 'violet', chapeu: 'bruxa' })).toMatchObject({
    cor: 'violet',
    chapeu: 'bruxa',
  })
  for (const hat of ['nenhum', 'cartola', ''])
    expect(notchRequest(approval(), 'Lia', { chapeu: hat })).not.toHaveProperty('chapeu')
})
