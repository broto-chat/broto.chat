import { describe, expect, test } from 'bun:test'
import { type Aprovacao, escreveNotch, leEntradaNotch } from '@broto/tipos'
import { type Busca, pedidoDoNotch, ServidorDoNotch, soNoApp } from './notchServidor'

/** The card, or the test fails: no `!` in the middle. */
function cartao(a: Aprovacao, nome = 'Lia') {
  const p = pedidoDoNotch(a, nome)
  if (!p) throw new Error('no card')
  return p
}

const ap = (x: Partial<Aprovacao> = {}): Aprovacao => ({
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
  risco: 'baixo',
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
    const p = cartao(ap())
    expect(p).toEqual({
      id: 'ap_1',
      versao: 'abcdef0123456789',
      agente: 'Lia',
      texto: 'Send the email to Ana',
      risco: 'baixo',
      tipo: 'aprovacao',
    })
    const linha = escreveNotch({ v: 1, tipo: 'pedidos', lista: [p] })
    expect(linha).not.toContain('never-in-notch')
    expect(linha).not.toContain('ana@example.com')
    expect(leEntradaNotch(linha.trim()).ok).toBe(true)
  })

  test.each([
    ['high risk', { risco: 'alto' as const }],
    ['action that cannot be undone', { irreversivel: true }],
    ['vault', { ferramenta: 'cofre_digitar' }],
    ['ask for a secret', { ferramenta: 'cofre_pedir' }],
    ['terminal command', { ferramenta: 'rodar_comando', risco: 'medio' as const }],
    ['no version', { versao: undefined }],
  ])('%s: only opens the app', (_, x) => {
    expect(soNoApp(ap(x))).toBe(true)
    const p = cartao(ap(x))
    expect(p.risco).toBe('alto')
    expect(leEntradaNotch(escreveNotch({ v: 1, tipo: 'pedidos', lista: [p] }).trim()).ok).toBe(true)
  })

  test('ordinary low and medium risk keep Allow', () => {
    expect(soNoApp(ap())).toBe(false)
    expect(pedidoDoNotch(ap({ risco: 'medio' }), 'Lia')?.risco).toBe('medio')
  })

  test('a multi-line title becomes one line, cut at the limit', () => {
    const p = cartao(ap({ titulo: `Line 1\nLine\t2 ${'x'.repeat(400)}` }))
    expect(p.texto.startsWith('Line 1 Line 2 ')).toBe(true)
    expect(p.texto.length).toBe(280)
    expect(leEntradaNotch(escreveNotch({ v: 1, tipo: 'pedidos', lista: [p] }).trim()).ok).toBe(true)
  })

  test('a request already decided or with an id outside the format does not go to the notch', () => {
    expect(pedidoDoNotch(ap({ estado: 'approved' }), 'Lia')).toBeNull()
    expect(pedidoDoNotch(ap({ id: '../x' }), 'Lia')).toBeNull()
  })
})

describe('notch server (#504)', () => {
  const monta = (status: Record<string, number> = {}) => {
    const pedidos: { url: string; method: string; body?: unknown }[] = []
    const busca: Busca = async (url, init) => {
      const method = init?.method ?? 'GET'
      pedidos.push({ url, method, body: init?.body ? JSON.parse(init.body) : undefined })
      const caminho = url.replace('http://local:4310/api', '')
      const corpo: Record<string, unknown> = {
        '/account': { pessoa: { id: 'p_1' }, workspaces: [{ id: 'ws_1' }, { id: 'ws_2' }] },
        '/w/ws_1/approvals?estado=pending': [ap(), ap({ id: 'ap_2', risco: 'alto' })],
        '/w/ws_1/agents': [{ id: 'ag_1', nome: 'Lia' }],
        '/w/ws_2/approvals?estado=pending': [ap({ id: 'ap_3', workspaceId: 'ws_2', agenteId: 'ag_9' })],
        '/w/ws_2/agents': [{ id: 'ag_9', nome: 'Max' }],
      }
      const s = status[`${method} ${caminho}`] ?? 200
      if (s === 0) throw new Error('offline')
      return { status: s, json: async () => corpo[caminho] ?? {} }
    }
    return { s: new ServidorDoNotch('http://local:4310/', busca), pedidos }
  }

  test('gathers the pending ones from all workspaces, with the agent name', async () => {
    const t = monta()
    const l = await t.s.pendentes()
    expect(l.map((p) => [p.id, p.agente, p.risco])).toEqual([
      ['ap_1', 'Lia', 'baixo'],
      ['ap_2', 'Lia', 'alto'],
      ['ap_3', 'Max', 'baixo'],
    ])
  })

  test('decides in the request workspace, with where notch and the version seen', async () => {
    const t = monta()
    await t.s.pendentes()
    expect(await t.s.decide('ap_3', 'approved', 'abcdef0123456789')).toBe('feita')
    expect(t.pedidos.at(-1)).toEqual({
      url: 'http://local:4310/api/w/ws_2/approvals/ap_3',
      method: 'POST',
      body: { decisao: 'approved', versao: 'abcdef0123456789', onde: 'notch', metodo: 'tap' },
    })
  })

  test('409 is changed; 401, 403, 400 and network are error', async () => {
    const t = monta({
      'POST /w/ws_1/approvals/ap_1': 409,
      'POST /w/ws_2/approvals/ap_3': 403,
    })
    await t.s.pendentes()
    expect(await t.s.decide('ap_1', 'approved', 'v')).toBe('mudou')
    expect(await t.s.decide('ap_3', 'declined', 'v')).toBe('erro')
    for (const s of [400, 401, 500, 0]) {
      const u = monta({ 'POST /w/ws_1/approvals/ap_1': s })
      await u.s.pendentes()
      expect(await u.s.decide('ap_1', 'approved', 'v')).toBe('erro')
    }
  })

  test('a missing or malformed version does not go to the server (avoids a 409 loop)', async () => {
    const t = monta()
    await t.s.pendentes()
    const n = t.pedidos.length
    expect(await t.s.decide('ap_3', 'declined', 'sem-versao')).toBe('erro')
    expect(await t.s.decide('ap_3', 'declined', 'a b')).toBe('erro')
    expect(t.pedidos.length).toBe(n)
  })

  test('a request the notch does not know does not go to the server', async () => {
    const t = monta()
    await t.s.pendentes()
    const n = t.pedidos.length
    expect(await t.s.decide('ap_x', 'approved', 'v')).toBe('mudou')
    expect(t.pedidos.length).toBe(n)
  })

  test('no session: empty list; server down: error for the caller to handle', async () => {
    const semSessao = new ServidorDoNotch('http://x', async () => ({
      status: 200,
      json: async () => ({ pessoa: null }),
    }))
    expect(await semSessao.pendentes()).toEqual([])
    const t = monta({ 'GET /account': 401 })
    expect(t.s.pendentes()).rejects.toThrow()
  })
})

test('the request carries the hat and color of who asks, and no hat when there is none', () => {
  expect(pedidoDoNotch(ap(), 'Lia', { cor: 'violet', chapeu: 'bruxa' })).toMatchObject({
    cor: 'violet',
    chapeu: 'bruxa',
  })
  for (const chapeu of ['nenhum', 'cartola', ''])
    expect(pedidoDoNotch(ap(), 'Lia', { chapeu })).not.toHaveProperty('chapeu')
})
