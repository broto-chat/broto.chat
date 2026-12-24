import { describe, expect, test } from 'bun:test'
import { type NotchInput, readNotchInput, writeNotch } from '@broto/types'
import {
  AssinanteNotch,
  currentStep,
  INBOX_MS,
  JUNCAO_MS,
  MIN_NOTICE_MS,
  REASON_MS,
  SPEECH_MS,
  SseReader,
  WAITS_MS,
  WITHOUT_DATA_MS,
} from './notchEvents'
import { NotchServer, type Search } from './notchServer'

// ---- a fake server, with a hand-driven clock and connections the test opens and closes

const tick = () => new Promise((r) => setTimeout(r, 0))
const deflate = async () => {
  for (let i = 0; i < 8; i++) await tick()
}

class Clock {
  t = 1_000_000
  private fila: { em: number; fn: () => void; id: number }[] = []
  private n = 0
  agora = () => this.t
  espera = (ms: number, fn: () => void) => {
    const id = ++this.n
    this.fila.push({ em: this.t + ms, fn, id })
    return () => {
      this.fila = this.fila.filter((x) => x.id !== id)
    }
  }
  async advance(ms: number) {
    const end = this.t + ms
    await deflate()
    for (;;) {
      this.fila.sort((a, b) => a.em - b.em)
      const next = this.fila[0]
      if (!next || next.em > end) break
      this.fila.shift()
      this.t = Math.max(this.t, next.em)
      next.fn()
      await deflate()
    }
    this.t = end
    await deflate()
  }
  get pendentes() {
    return this.fila.length
  }
}

interface Connection {
  url: string
  headers: Record<string, string>
  signal: AbortSignal
  manda: (text: string) => void
  fecha: () => void
}

const exec = (id: string, agentId: string, state: string, extra: Record<string, unknown> = {}) => ({
  id,
  workspaceId: 'w1',
  agenteId: agentId,
  estado: state,
  titulo: `Job ${id}`,
  passos: [{ texto: `step of ${id}`, estado: 'rodando', em: 1 }],
  atualizadoEm: 1,
  ...extra,
})

const approval = (id: string, agentId = 'ag1', extra: Record<string, unknown> = {}) => ({
  id,
  versao: 'v1abcdef',
  agenteId: agentId,
  ferramenta: 'email_enviar',
  argumentos: { para: 'ana@example.com', senha: 'never-in-notch' },
  titulo: 'Send the email',
  risco: 'low',
  estado: 'pending',
  ...extra,
})

function build(options: { agentes?: string[] } = {}) {
  const rel = new Clock()
  const data = {
    pessoa: true,
    workspaces: ['w1'],
    agentes: (options.agentes ?? ['ag1', 'ag2', 'ag3', 'ag4']).map((id, i) => ({
      id,
      nome: `Agent ${i + 1}`,
      pausado: false,
    })),
    aprovacoes: [] as unknown[],
    execucoes: [] as unknown[],
    principal: null as string | null,
    caixa: [] as unknown[],
    falha: 0 as number,
    /** a second workspace, with its own team and right hand */
    w2: null as null | { agentes: unknown[]; principal: string; aprovacoes: unknown[]; execucoes: unknown[] },
  }
  const networkRequests: string[] = []
  const bodies: string[] = []
  const search: Search = async (url, init) => {
    networkRequests.push(url)
    if (init?.body) bodies.push(init.body)
    if (data.falha) return { status: data.falha, json: async () => ({}) }
    const path = url.replace(/^.*\/api/, '')
    const response = (x: unknown) => ({ status: 200, json: async () => x })
    if (path === '/account')
      return response({
        pessoa: data.pessoa ? { id: 'p1' } : null,
        workspaces: data.workspaces.map((id) => ({ id })),
      })
    if (data.w2 && path.startsWith('/w/w2')) {
      if (path === '/w/w2') return response({ workspace: { ajustes: { principalId: data.w2.principal } } })
      if (path.includes('/approvals')) return response(data.w2.aprovacoes)
      if (path.includes('/agents')) return response(data.w2.agentes)
      if (path.includes('/runs')) return response(data.w2.execucoes)
      return { status: 404, json: async () => ({}) }
    }
    if (path === '/w/w1') return response({ workspace: { ajustes: { principalId: data.principal } } })
    if (path === '/w/w1/inbox') return response({ itens: data.caixa })
    if (path === '/w/w1/quick-conversation') return response({ id: 'cr1' })
    if (path === '/w/w1/conversations/cr1/messages') return { status: 201, json: async () => ({}) }
    if (path.includes('/approvals')) return response(data.aprovacoes)
    if (path.includes('/agents')) return response(data.agentes)
    if (path.includes('/runs')) return response(data.execucoes)
    return { status: 404, json: async () => ({}) }
  }
  const connections: Connection[] = []
  const sent: NotchInput[] = []
  const records: string[] = []
  const a = new AssinanteNotch({
    servidor: () => new NotchServer('http://127.0.0.1:4310', search),
    fluxo: async (url, init) => {
      let ctl!: ReadableStreamDefaultController<Uint8Array>
      let closed = false
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          ctl = c
        },
      })
      const fecha = () => {
        if (closed) return
        closed = true
        try {
          ctl.close()
        } catch {}
      }
      init.signal.addEventListener('abort', () => {
        if (closed) return
        closed = true
        try {
          ctl.error(new Error('abortado'))
        } catch {}
      })
      const enc = new TextEncoder()
      connections.push({
        url,
        headers: init.headers,
        signal: init.signal,
        manda: (t) => !closed && ctl.enqueue(enc.encode(t)),
        fecha,
      })
      return { status: 200, body }
    },
    envia: (m) => sent.push(m),
    registra: (t) => records.push(t),
    agora: rel.agora,
    espera: rel.espera,
  })
  const notice = (c: Connection, x: unknown) => c.manda(`event: aviso\ndata: ${JSON.stringify(x)}\n\n`)
  const type = <T extends NotchInput['tipo']>(t: T) =>
    sent.filter((m) => m.tipo === t) as Extract<NotchInput, { tipo: T }>[]
  return {
    rel,
    dados: data,
    busca: search,
    pedidosDeRede: networkRequests,
    corpos: bodies,
    conexoes: connections,
    enviados: sent,
    registros: records,
    a,
    aviso: notice,
    tipo: type,
  }
}

describe('LeitorSse', () => {
  test('joins chunks, accepts CRLF and ignores comments', () => {
    const seen: [string, string][] = []
    const l = new SseReader((e, d) => seen.push([e, d]))
    l.push('event: pron')
    l.push('to\r\ndata: {}\r\n\r\n: comment\n')
    l.push('event: aviso\ndata: {"a":1}\n\nevent: ping\ndata: {}\n\n')
    expect(seen).toEqual([
      ['pronto', '{}'],
      ['aviso', '{"a":1}'],
      ['ping', '{}'],
    ])
  })
})

describe('SSE subscription in the main process (#630)', () => {
  test('turns on: initial snapshot, one connection per workspace, no credential in the request or the helper', async () => {
    const m = build()
    m.dados.aprovacoes = [approval('ap1')]
    m.dados.execucoes = [exec('ex1', 'ag1', 'running')]
    m.a.enable()
    await deflate()
    expect(m.conexoes).toHaveLength(1)
    expect(m.conexoes[0]?.url).toBe('http://127.0.0.1:4310/api/w/w1/events')
    expect(Object.keys(m.conexoes[0]?.headers ?? {})).toEqual(['accept'])
    const state = m.tipo('estado')[0]
    expect(state?.pedeVoce).toBe(1)
    expect(state?.time[0]).toEqual({ id: 'ag1', nome: 'Agent 1', estado: 'trabalhando' })
    expect(m.tipo('pedidos')[0]?.lista.map((p) => p.id)).toEqual(['ap1'])
    expect(m.tipo('execucoes')[0]?.lista[0]).toEqual({ id: 'ex1', agente: 'Agent 1', passo: 'step of ex1' })
    // no argument or secret reaches the helper, and everything is valid protocol
    for (const e of m.enviados) {
      const l = writeNotch(e)
      expect(l).not.toContain('never-in-notch')
      expect(l).not.toContain('ana@example.com')
      expect(readNotchInput(l.trim()).ok).toBe(true)
    }
    m.a.disable()
  })

  test('the notch does not send Broto preferences: it only follows the mascot', async () => {
    const m = build()
    m.a.enable()
    await deflate()
    expect(m.tipo('prefs')).toHaveLength(0)
    expect(m.tipo('estado')).toHaveLength(1)
    m.a.disable()
  })

  test('merging: several changes within 250 ms become one send of each type', async () => {
    const m = build()
    m.a.enable()
    await deflate()
    const before = m.enviados.length
    const c = m.conexoes[0] as Connection
    // the first change goes through right away (the snapshot just went out, so it waits for the rest of the window)
    await m.rel.advance(JUNCAO_MS)
    const base = m.enviados.length
    expect(base).toBeGreaterThanOrEqual(before)
    m.aviso(c, { tipo: 'execucao', execucao: exec('ex1', 'ag1', 'running') })
    await deflate()
    for (let i = 0; i < 5; i++) {
      m.aviso(c, {
        tipo: 'execucao',
        execucao: exec('ex1', 'ag1', 'running', {
          passos: [{ texto: `passo ${i}`, estado: 'rodando', em: i }],
        }),
      })
      await deflate()
    }
    // within the window, only the first went out; the rest waits
    const left = m.enviados.slice(base).filter((x) => x.tipo === 'execucoes')
    expect(left.length).toBeLessThanOrEqual(1)
    await m.rel.advance(JUNCAO_MS)
    const all = m.tipo('execucoes')
    expect(all[all.length - 1]?.lista[0]?.passo).toBe('passo 4')
    // never two updates of the same type less than 250 ms apart: in total, well under 6
    expect(all.length).toBeLessThanOrEqual(3)
    m.a.disable()
  })

  test('executions: only the step of the 3 agents that moved most recently', async () => {
    const m = build()
    m.dados.execucoes = [
      exec('e1', 'ag1', 'running', { atualizadoEm: 10 }),
      exec('e2', 'ag2', 'running', { atualizadoEm: 40 }),
      exec('e3', 'ag3', 'running', { atualizadoEm: 30 }),
      exec('e4', 'ag4', 'running', { atualizadoEm: 20 }),
      exec('e5', 'ag2', 'running', { atualizadoEm: 5 }),
    ]
    m.a.enable()
    await deflate()
    expect(m.tipo('execucoes')[0]?.lista.map((x) => x.id)).toEqual(['e2', 'e3', 'e4'])
    m.a.disable()
  })

  test('new request reacts and counts in pedeVoce; decided disappears', async () => {
    const m = build()
    m.a.enable()
    await deflate()
    await m.rel.advance(JUNCAO_MS)
    const c = m.conexoes[0] as Connection
    m.aviso(c, { tipo: 'aprovacao', aprovacao: approval('ap9', 'ag2') })
    await m.rel.advance(JUNCAO_MS)
    const r = m.enviados.filter((x) => x.tipo === 'reacao')
    // the right hand announces it, with the name of whoever asks
    expect(r).toEqual([
      {
        v: 1,
        tipo: 'reacao',
        agente: 'Seiva',
        reacao: 'pedido',
        texto: 'Agent 2 needs you: Send the email',
      },
    ])
    const est = m.tipo('estado')
    expect(est[est.length - 1]?.pedeVoce).toBe(1)
    // the same request again (new version) does not react again
    m.aviso(c, { tipo: 'aprovacao', aprovacao: approval('ap9', 'ag2', { versao: 'v2abcdef' }) })
    await m.rel.advance(JUNCAO_MS)
    expect(m.enviados.filter((x) => x.tipo === 'reacao')).toHaveLength(1)
    // decided elsewhere: leaves the notch
    m.aviso(c, { tipo: 'aprovacao', aprovacao: approval('ap9', 'ag2', { estado: 'approved' }) })
    await m.rel.advance(JUNCAO_MS)
    const request = m.tipo('pedidos')
    expect(request[request.length - 1]?.lista).toEqual([])
    m.a.disable()
  })

  test('delivery and failure react; an execution that already arrived finished does not react', async () => {
    const m = build()
    m.dados.execucoes = [exec('e1', 'ag1', 'running'), exec('e2', 'ag2', 'running')]
    m.a.enable()
    await deflate()
    await m.rel.advance(JUNCAO_MS)
    const c = m.conexoes[0] as Connection
    m.aviso(c, { tipo: 'execucao', execucao: exec('e1', 'ag1', 'ready') })
    m.aviso(c, { tipo: 'execucao', execucao: exec('e2', 'ag2', 'failed', { erro: 'error secret' }) })
    m.aviso(c, { tipo: 'execucao', execucao: exec('e7', 'ag3', 'ready') })
    await m.rel.advance(JUNCAO_MS)
    const r = () => m.enviados.filter((x) => x.tipo === 'reacao')
    // the first goes through right away; the other waits for the right hand's interval
    expect(r()).toEqual([
      { v: 1, tipo: 'reacao', agente: 'Seiva', reacao: 'entrega', texto: 'Agent 1 finished: Job e1' },
    ])
    await m.rel.advance(MIN_NOTICE_MS)
    expect(r().at(-1)).toEqual({
      v: 1,
      tipo: 'reacao',
      agente: 'Seiva',
      reacao: 'falha',
      texto: 'Agent 2 is stuck: Job e2',
    })
    expect(JSON.stringify(r())).not.toContain('error secret')
    m.a.disable()
  })

  test('burst: a single notice, and the next waits for the right hand interval', async () => {
    const m = build()
    m.a.enable()
    await deflate()
    await m.rel.advance(JUNCAO_MS)
    const c = m.conexoes[0] as Connection
    for (let i = 0; i < 8; i++) m.aviso(c, { tipo: 'aprovacao', aprovacao: approval(`ap${i}`) })
    await m.rel.advance(JUNCAO_MS)
    const notices = () => m.enviados.filter((x) => x.tipo === 'reacao')
    // the first right away; the rest waits and becomes a single notice, with the count of what is left
    expect(notices()).toHaveLength(1)
    await m.rel.advance(MIN_NOTICE_MS / 2)
    expect(notices()).toHaveLength(1)
    await m.rel.advance(MIN_NOTICE_MS / 2)
    expect(notices()).toHaveLength(2)
    expect(JSON.stringify(notices()[1])).toContain('Send the email (+6 novidades)')
    await m.rel.advance(MIN_NOTICE_MS * 3)
    expect(notices()).toHaveLength(2)
    m.a.disable()
  })

  test('the right hand goes to the notch with how many are working', async () => {
    const m = build()
    m.dados.principal = 'ag3'
    m.dados.execucoes = [
      exec('e1', 'ag1', 'running'),
      exec('e2', 'ag2', 'queued'),
      exec('e3', 'ag4', 'waiting'),
    ]
    m.a.enable()
    await deflate()
    await m.rel.advance(JUNCAO_MS)
    expect(m.tipo('braco').at(-1)).toEqual({ v: 1, tipo: 'braco', nome: 'Agent 3', trabalhando: 2 })
    m.a.disable()
  })

  test('inbox questions go into "asks you" and the inbox is re-read after messages', async () => {
    const m = build()
    const question = {
      chave: 'pg:m1',
      tipo: 'pergunta',
      titulo: 'Which pricing model?',
      texto: '',
      em: 1,
      agenteId: 'ag2',
      autor: 'Agent 2',
      alvo: { tela: 'conversa', conversaId: 'c1' },
      pendente: true,
      acao: { tipo: 'escolhas', mensagemId: 'm1', opcoes: ['A', 'B'] },
    }
    m.dados.caixa = [question, { ...question, chave: 'ap:x', tipo: 'aprovacao', acao: undefined }]
    m.a.enable()
    await deflate()
    await m.rel.advance(JUNCAO_MS)
    expect(m.tipo('pedidos').at(-1)?.lista).toEqual([
      {
        id: 'm1',
        versao: 'sem-versao',
        agente: 'Agent 2',
        texto: 'Which pricing model?',
        risco: 'baixo',
        tipo: 'pergunta',
        opcoes: ['A', 'B'],
      },
    ])
    expect(m.tipo('estado').at(-1)?.pedeVoce).toBe(1)
    // answered in the app: the re-read inbox drops the question
    m.dados.caixa = []
    const c = m.conexoes[0] as Connection
    m.aviso(c, { tipo: 'mensagem-alterada', conversaId: 'c1', mensagem: { id: 'm1', autorTipo: 'agent' } })
    await m.rel.advance(INBOX_MS + JUNCAO_MS)
    expect(m.tipo('pedidos').at(-1)?.lista).toEqual([])
    m.a.disable()
  })

  test('speak: secret does not leave; the text goes to the quick chat and the answer comes back', async () => {
    const m = build()
    m.dados.principal = 'ag1'
    m.a.enable()
    await deflate()
    await m.rel.advance(JUNCAO_MS)
    const key = ['sk-', 'proj', 'AbCdEfGhIjKl12345678'].join('')
    await m.a.speak(1, `use the key ${key}`)
    expect(m.tipo('fala')).toEqual([{ v: 1, tipo: 'fala', n: 1, estado: 'recusada' }])
    expect(m.pedidosDeRede.some((u) => u.includes('quick-conversation'))).toBe(false)
    expect(m.registros.join(' ')).not.toContain(key)

    await m.a.speak(2, 'Which is the most urgent?')
    expect(m.tipo('fala').at(-1)).toEqual({ v: 1, tipo: 'fala', n: 2, estado: 'enviando' })
    expect(m.corpos.at(-1)).toBe(JSON.stringify({ texto: 'Which is the most urgent?', onde: 'notch' }))
    const c = m.conexoes[0] as Connection
    // a message from another conversation is not the answer
    m.aviso(c, {
      tipo: 'mensagem',
      conversaId: 'c9',
      mensagem: { autorTipo: 'agent', autorId: 'ag1', texto: 'other' },
    })
    m.aviso(c, {
      tipo: 'mensagem',
      conversaId: 'cr1',
      mensagem: { autorTipo: 'agent', autorId: 'ag1', texto: 'The price\nof #422.' },
    })
    await m.rel.advance(JUNCAO_MS)
    expect(m.tipo('fala').at(-1)).toEqual({
      v: 1,
      tipo: 'fala',
      n: 2,
      estado: 'respondeu',
      texto: 'The price of #422.',
    })
    expect(m.registros.join(' ')).not.toContain('most urgent')
    m.a.disable()
  })

  test('speaking with no answer in time becomes an error; with no right hand, an immediate error', async () => {
    const m = build()
    m.a.enable()
    await deflate()
    await m.a.speak(1, 'hi')
    expect(m.tipo('fala')).toEqual([{ v: 1, tipo: 'fala', n: 1, estado: 'erro' }])
    m.a.disable()

    const m2 = build()
    m2.dados.principal = 'ag1'
    m2.a.enable()
    await deflate()
    await m2.a.speak(5, 'hi')
    await m2.rel.advance(SPEECH_MS)
    expect(m2.tipo('fala').at(-1)).toEqual({ v: 1, tipo: 'fala', n: 5, estado: 'erro' })
    m2.a.disable()
  })

  test('the speech execution fails: the posted reason becomes the answer, without waiting for the deadline', async () => {
    const m = build()
    m.dados.principal = 'ag1'
    m.a.enable()
    await deflate()
    await m.a.speak(1, 'hi')
    const c = m.conexoes[0] as Connection
    m.aviso(c, { tipo: 'execucao', execucao: exec('e1', 'ag1', 'failed', { conversaId: 'cr1' }) })
    m.aviso(c, {
      tipo: 'mensagem',
      conversaId: 'cr1',
      mensagem: {
        autorTipo: 'agent',
        autorId: 'ag1',
        texto: '',
        partes: [{ tipo: 'error', texto: 'Account usage limit reached' }],
      },
    })
    await m.rel.advance(JUNCAO_MS)
    expect(m.tipo('fala').at(-1)).toEqual({
      v: 1,
      tipo: 'fala',
      n: 1,
      estado: 'respondeu',
      texto: "I couldn't reply: Account usage limit reached",
    })
    m.a.disable()
  })

  test('the speech execution fails without a reason, or stops: error in seconds, not minutes', async () => {
    const m = build()
    m.dados.principal = 'ag1'
    m.a.enable()
    await deflate()
    await m.a.speak(1, 'hi')
    const c = m.conexoes[0] as Connection
    m.aviso(c, { tipo: 'execucao', execucao: exec('e1', 'ag1', 'failed', { conversaId: 'cr1' }) })
    await m.rel.advance(REASON_MS)
    expect(m.tipo('fala').at(-1)).toEqual({ v: 1, tipo: 'fala', n: 1, estado: 'erro' })

    await m.a.speak(2, 'again')
    m.aviso(c, { tipo: 'execucao', execucao: exec('e2', 'ag1', 'stopped', { conversaId: 'cr1' }) })
    await m.rel.advance(JUNCAO_MS)
    expect(m.tipo('fala').at(-1)).toEqual({ v: 1, tipo: 'fala', n: 2, estado: 'erro' })
    m.a.disable()
  })

  test('the notch shows the workspace open in the app: only its team, requests and right hand', async () => {
    const m = build()
    m.dados.workspaces = ['w1', 'w2']
    m.dados.principal = 'ag1'
    m.dados.aprovacoes = [approval('ap1', 'ag1')]
    m.dados.w2 = {
      agentes: [{ id: 'bx', nome: 'Bia', pausado: false }],
      principal: 'bx',
      aprovacoes: [],
      execucoes: [exec('e9', 'bx', 'running', { workspaceId: 'w2' })],
    }
    m.a.enable()
    await deflate()
    await m.rel.advance(JUNCAO_MS)
    expect(m.tipo('braco').at(-1)?.nome).toBe('Agent 1')
    expect(m.tipo('estado').at(-1)?.pedeVoce).toBe(1)
    expect(m.tipo('esquecer')).toHaveLength(0)

    m.a.changeWorkspace('w2')
    await m.rel.advance(JUNCAO_MS)
    expect(m.tipo('braco').at(-1)).toEqual({ v: 1, tipo: 'braco', nome: 'Bia', trabalhando: 1 })
    // the conversation on screen was with the other workspace's right hand
    expect(m.tipo('esquecer')).toHaveLength(1)
    const state = m.tipo('estado').at(-1)
    expect(state?.pedeVoce).toBe(0)
    expect(state?.time.map((a) => a.nome)).toEqual(['Bia'])
    expect(m.tipo('pedidos').at(-1)?.lista).toEqual([])

    // a new request from another workspace does not become a notice here
    const notices = m.tipo('reacao').length
    m.aviso(m.conexoes[0] as Connection, { tipo: 'aprovacao', aprovacao: approval('ap2', 'ag2') })
    await m.rel.advance(MIN_NOTICE_MS)
    expect(m.tipo('reacao')).toHaveLength(notices)

    // speech goes to the right hand of the open workspace
    await m.a.speak(1, 'hi')
    expect(m.pedidosDeRede.some((u) => u.endsWith('/w/w2/quick-conversation'))).toBe(true)
    expect(m.pedidosDeRede.some((u) => u.endsWith('/w/w1/quick-conversation'))).toBe(false)
    m.a.disable()
  })

  test('connection drops: waits 1 s, redoes the snapshot and reopens, with no stale reaction', async () => {
    const m = build()
    m.a.enable()
    await deflate()
    await m.rel.advance(JUNCAO_MS)
    const photos = () => m.pedidosDeRede.filter((u) => u.endsWith('/account')).length
    expect(photos()).toBe(1)
    m.dados.aprovacoes = [approval('ap5')] // arrived while it was away
    ;(m.conexoes[0] as Connection).fecha()
    await deflate()
    expect(m.conexoes).toHaveLength(1) // still waiting
    await m.rel.advance(WAITS_MS[0] - 1)
    expect(m.conexoes).toHaveLength(1)
    await m.rel.advance(1)
    expect(photos()).toBe(2)
    expect(m.conexoes).toHaveLength(2)
    await m.rel.advance(JUNCAO_MS)
    const request = m.tipo('pedidos')
    expect(request[request.length - 1]?.lista.map((p) => p.id)).toEqual(['ap5'])
    expect(m.enviados.filter((x) => x.tipo === 'reacao')).toHaveLength(0)
    m.a.disable()
  })

  test('server down: retries with growing wait and comes back when it answers', async () => {
    const m = build()
    m.dados.falha = 503
    m.a.enable()
    await deflate()
    expect(m.conexoes).toHaveLength(0)
    const photos = () => m.pedidosDeRede.filter((u) => u.endsWith('/account')).length
    expect(photos()).toBe(1)
    await m.rel.advance(WAITS_MS[0])
    expect(photos()).toBe(2)
    await m.rel.advance(WAITS_MS[1] - 1)
    expect(photos()).toBe(2)
    await m.rel.advance(1)
    expect(photos()).toBe(3)
    m.dados.falha = 0
    await m.rel.advance(WAITS_MS[2])
    expect(m.conexoes).toHaveLength(1)
    expect(m.registros.some((r) => r.includes('no server'))).toBe(true)
    m.a.disable()
  })

  test('Mac sleeping and waking: redoes the connection and snapshot right away', async () => {
    const m = build()
    m.a.enable()
    await deflate()
    const first = m.conexoes[0] as Connection
    // it slept: the connection was left half open, nothing arrives or drops
    await m.rel.advance(20_000)
    m.dados.execucoes = [exec('ex1', 'ag1', 'running')]
    m.a.acordou()
    await deflate()
    expect(first.signal.aborted).toBe(true)
    expect(m.conexoes).toHaveLength(2)
    await m.rel.advance(JUNCAO_MS)
    const ex = m.tipo('execucoes')
    expect(ex[ex.length - 1]?.lista[0]?.id).toBe('ex1')
    m.a.disable()
  })

  test('connection silent for 70 s is taken as dead and redone', async () => {
    const m = build()
    m.a.enable()
    await deflate()
    await m.rel.advance(WITHOUT_DATA_MS - 1000)
    // a ping renews the deadline
    ;(m.conexoes[0] as Connection).manda('event: ping\ndata: {}\n\n')
    await deflate()
    await m.rel.advance(WITHOUT_DATA_MS - 1000)
    expect(m.conexoes).toHaveLength(1)
    await m.rel.advance(1000)
    await m.rel.advance(WAITS_MS[0])
    expect(m.conexoes).toHaveLength(2)
    expect(m.registros.some((r) => r.includes('went quiet'))).toBe(true)
    m.a.disable()
  })

  test('the server says reload: new snapshot', async () => {
    const m = build()
    m.a.enable()
    await deflate()
    const c = m.conexoes[0] as Connection
    m.dados.execucoes = [exec('ex2', 'ag3', 'running')]
    c.manda('event: recarregar\ndata: {}\n\n')
    await deflate()
    await m.rel.advance(WAITS_MS[0])
    expect(m.conexoes).toHaveLength(2)
    await m.rel.advance(JUNCAO_MS)
    const ex = m.tipo('execucoes')
    expect(ex[ex.length - 1]?.lista[0]?.id).toBe('ex2')
    m.a.disable()
  })

  test('no login (account without a person): does not open a connection and looks again later', async () => {
    const m = build()
    m.dados.pessoa = false
    m.a.enable()
    await deflate()
    expect(m.conexoes).toHaveLength(0)
    m.dados.pessoa = true
    await m.rel.advance(WAITS_MS[0])
    expect(m.conexoes).toHaveLength(1)
    m.a.disable()
  })

  test('turns off: closes the connection, cancels the waits and does not reopen', async () => {
    const m = build()
    m.a.enable()
    await deflate()
    const c = m.conexoes[0] as Connection
    m.a.disable()
    await deflate()
    expect(c.signal.aborted).toBe(true)
    expect(m.rel.pendentes).toBe(0)
    await m.rel.advance(60_000)
    expect(m.conexoes).toHaveLength(1)
    expect(m.a.ligado).toBe(false)
    // turning on again starts from scratch
    m.a.enable()
    await deflate()
    expect(m.conexoes).toHaveLength(2)
    m.a.disable()
  })

  test('paused agent stays out; a notice of an uninteresting type sends nothing', async () => {
    const m = build()
    m.dados.agentes[1] = { id: 'ag2', nome: 'Agent 2', pausado: true }
    m.a.enable()
    await deflate()
    await m.rel.advance(JUNCAO_MS)
    expect(m.tipo('estado')[0]?.time.map((x) => x.id)).not.toContain('ag2')
    const n = m.enviados.length
    m.aviso(m.conexoes[0] as Connection, { tipo: 'mensagem', conversaId: 'c1', mensagem: { texto: 'hi' } })
    await m.rel.advance(JUNCAO_MS * 2)
    expect(m.enviados.length).toBe(n)
    m.a.disable()
  })
})

describe('current step', () => {
  test('the running one; otherwise the last; otherwise the title; no line breaks', () => {
    expect(
      currentStep({
        titulo: 't',
        passos: [
          { texto: 'a', estado: 'feito', em: 1 },
          { texto: 'b\nc', estado: 'rodando', em: 2 },
          { texto: 'd', estado: 'feito', em: 3 },
        ],
      }),
    ).toBe('b c')
    expect(currentStep({ titulo: 't', passos: [{ texto: 'z', estado: 'feito', em: 1 }] })).toBe('z')
    expect(currentStep({ titulo: 'Title', passos: [] })).toBe('Title')
    expect(currentStep({ titulo: '', passos: [] })).toBe('Trabalhando')
  })
})
