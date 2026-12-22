import { describe, expect, test } from 'bun:test'
import { type EntradaNotch, escreveNotch, leEntradaNotch } from '@broto/tipos'
import {
  AssinanteNotch,
  AVISO_MIN_MS,
  CAIXA_MS,
  ESPERAS_MS,
  FALA_MS,
  JUNCAO_MS,
  LeitorSse,
  MOTIVO_MS,
  passoAtual,
  SEM_DADO_MS,
} from './notchEventos'
import { type Busca, ServidorDoNotch } from './notchServidor'

// ---- a fake server, with a hand-driven clock and connections the test opens and closes

const tick = () => new Promise((r) => setTimeout(r, 0))
const esvazia = async () => {
  for (let i = 0; i < 8; i++) await tick()
}

class Relogio {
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
  async avanca(ms: number) {
    const fim = this.t + ms
    await esvazia()
    for (;;) {
      this.fila.sort((a, b) => a.em - b.em)
      const prox = this.fila[0]
      if (!prox || prox.em > fim) break
      this.fila.shift()
      this.t = Math.max(this.t, prox.em)
      prox.fn()
      await esvazia()
    }
    this.t = fim
    await esvazia()
  }
  get pendentes() {
    return this.fila.length
  }
}

interface Conexao {
  url: string
  headers: Record<string, string>
  signal: AbortSignal
  manda: (texto: string) => void
  fecha: () => void
}

const exec = (id: string, agenteId: string, estado: string, extra: Record<string, unknown> = {}) => ({
  id,
  workspaceId: 'w1',
  agenteId,
  estado,
  titulo: `Job ${id}`,
  passos: [{ texto: `step of ${id}`, estado: 'rodando', em: 1 }],
  atualizadoEm: 1,
  ...extra,
})

const aprovacao = (id: string, agenteId = 'ag1', extra: Record<string, unknown> = {}) => ({
  id,
  versao: 'v1abcdef',
  agenteId,
  ferramenta: 'email_enviar',
  argumentos: { para: 'ana@example.com', senha: 'never-in-notch' },
  titulo: 'Send the email',
  risco: 'baixo',
  estado: 'pendente',
  ...extra,
})

function monta(opcoes: { agentes?: string[] } = {}) {
  const rel = new Relogio()
  const dados = {
    pessoa: true,
    workspaces: ['w1'],
    agentes: (opcoes.agentes ?? ['ag1', 'ag2', 'ag3', 'ag4']).map((id, i) => ({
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
  const pedidosDeRede: string[] = []
  const corpos: string[] = []
  const busca: Busca = async (url, init) => {
    pedidosDeRede.push(url)
    if (init?.body) corpos.push(init.body)
    if (dados.falha) return { status: dados.falha, json: async () => ({}) }
    const caminho = url.replace(/^.*\/api/, '')
    const resp = (x: unknown) => ({ status: 200, json: async () => x })
    if (caminho === '/account')
      return resp({
        pessoa: dados.pessoa ? { id: 'p1' } : null,
        workspaces: dados.workspaces.map((id) => ({ id })),
      })
    if (dados.w2 && caminho.startsWith('/w/w2')) {
      if (caminho === '/w/w2') return resp({ workspace: { ajustes: { principalId: dados.w2.principal } } })
      if (caminho.includes('/approvals')) return resp(dados.w2.aprovacoes)
      if (caminho.includes('/agents')) return resp(dados.w2.agentes)
      if (caminho.includes('/runs')) return resp(dados.w2.execucoes)
      return { status: 404, json: async () => ({}) }
    }
    if (caminho === '/w/w1') return resp({ workspace: { ajustes: { principalId: dados.principal } } })
    if (caminho === '/w/w1/inbox') return resp({ itens: dados.caixa })
    if (caminho === '/w/w1/quick-conversation') return resp({ id: 'cr1' })
    if (caminho === '/w/w1/conversations/cr1/messages') return { status: 201, json: async () => ({}) }
    if (caminho.includes('/approvals')) return resp(dados.aprovacoes)
    if (caminho.includes('/agents')) return resp(dados.agentes)
    if (caminho.includes('/runs')) return resp(dados.execucoes)
    return { status: 404, json: async () => ({}) }
  }
  const conexoes: Conexao[] = []
  const enviados: EntradaNotch[] = []
  const registros: string[] = []
  const a = new AssinanteNotch({
    servidor: () => new ServidorDoNotch('http://127.0.0.1:4310', busca),
    fluxo: async (url, init) => {
      let ctl!: ReadableStreamDefaultController<Uint8Array>
      let fechado = false
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          ctl = c
        },
      })
      const fecha = () => {
        if (fechado) return
        fechado = true
        try {
          ctl.close()
        } catch {}
      }
      init.signal.addEventListener('abort', () => {
        if (fechado) return
        fechado = true
        try {
          ctl.error(new Error('abortado'))
        } catch {}
      })
      const enc = new TextEncoder()
      conexoes.push({
        url,
        headers: init.headers,
        signal: init.signal,
        manda: (t) => !fechado && ctl.enqueue(enc.encode(t)),
        fecha,
      })
      return { status: 200, body }
    },
    envia: (m) => enviados.push(m),
    registra: (t) => registros.push(t),
    agora: rel.agora,
    espera: rel.espera,
  })
  const aviso = (c: Conexao, x: unknown) => c.manda(`event: aviso\ndata: ${JSON.stringify(x)}\n\n`)
  const tipo = <T extends EntradaNotch['tipo']>(t: T) =>
    enviados.filter((m) => m.tipo === t) as Extract<EntradaNotch, { tipo: T }>[]
  return { rel, dados, busca, pedidosDeRede, corpos, conexoes, enviados, registros, a, aviso, tipo }
}

describe('LeitorSse', () => {
  test('joins chunks, accepts CRLF and ignores comments', () => {
    const vistos: [string, string][] = []
    const l = new LeitorSse((e, d) => vistos.push([e, d]))
    l.empurra('event: pron')
    l.empurra('to\r\ndata: {}\r\n\r\n: comment\n')
    l.empurra('event: aviso\ndata: {"a":1}\n\nevent: ping\ndata: {}\n\n')
    expect(vistos).toEqual([
      ['pronto', '{}'],
      ['aviso', '{"a":1}'],
      ['ping', '{}'],
    ])
  })
})

describe('SSE subscription in the main process (#630)', () => {
  test('turns on: initial snapshot, one connection per workspace, no credential in the request or the helper', async () => {
    const m = monta()
    m.dados.aprovacoes = [aprovacao('ap1')]
    m.dados.execucoes = [exec('ex1', 'ag1', 'rodando')]
    m.a.liga()
    await esvazia()
    expect(m.conexoes).toHaveLength(1)
    expect(m.conexoes[0]?.url).toBe('http://127.0.0.1:4310/api/w/w1/events')
    expect(Object.keys(m.conexoes[0]?.headers ?? {})).toEqual(['accept'])
    const estado = m.tipo('estado')[0]
    expect(estado?.pedeVoce).toBe(1)
    expect(estado?.time[0]).toEqual({ id: 'ag1', nome: 'Agent 1', estado: 'trabalhando' })
    expect(m.tipo('pedidos')[0]?.lista.map((p) => p.id)).toEqual(['ap1'])
    expect(m.tipo('execucoes')[0]?.lista[0]).toEqual({ id: 'ex1', agente: 'Agent 1', passo: 'step of ex1' })
    // no argument or secret reaches the helper, and everything is valid protocol
    for (const e of m.enviados) {
      const l = escreveNotch(e)
      expect(l).not.toContain('never-in-notch')
      expect(l).not.toContain('ana@example.com')
      expect(leEntradaNotch(l.trim()).ok).toBe(true)
    }
    m.a.desliga()
  })

  test('the notch does not send Broto preferences: it only follows the mascot', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    expect(m.tipo('prefs')).toHaveLength(0)
    expect(m.tipo('estado')).toHaveLength(1)
    m.a.desliga()
  })

  test('merging: several changes within 250 ms become one send of each type', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    const antes = m.enviados.length
    const c = m.conexoes[0] as Conexao
    // the first change goes through right away (the snapshot just went out, so it waits for the rest of the window)
    await m.rel.avanca(JUNCAO_MS)
    const base = m.enviados.length
    expect(base).toBeGreaterThanOrEqual(antes)
    m.aviso(c, { tipo: 'execucao', execucao: exec('ex1', 'ag1', 'rodando') })
    await esvazia()
    for (let i = 0; i < 5; i++) {
      m.aviso(c, {
        tipo: 'execucao',
        execucao: exec('ex1', 'ag1', 'rodando', {
          passos: [{ texto: `passo ${i}`, estado: 'rodando', em: i }],
        }),
      })
      await esvazia()
    }
    // within the window, only the first went out; the rest waits
    const saiu = m.enviados.slice(base).filter((x) => x.tipo === 'execucoes')
    expect(saiu.length).toBeLessThanOrEqual(1)
    await m.rel.avanca(JUNCAO_MS)
    const todas = m.tipo('execucoes')
    expect(todas[todas.length - 1]?.lista[0]?.passo).toBe('passo 4')
    // never two updates of the same type less than 250 ms apart: in total, well under 6
    expect(todas.length).toBeLessThanOrEqual(3)
    m.a.desliga()
  })

  test('executions: only the step of the 3 agents that moved most recently', async () => {
    const m = monta()
    m.dados.execucoes = [
      exec('e1', 'ag1', 'rodando', { atualizadoEm: 10 }),
      exec('e2', 'ag2', 'rodando', { atualizadoEm: 40 }),
      exec('e3', 'ag3', 'rodando', { atualizadoEm: 30 }),
      exec('e4', 'ag4', 'rodando', { atualizadoEm: 20 }),
      exec('e5', 'ag2', 'rodando', { atualizadoEm: 5 }),
    ]
    m.a.liga()
    await esvazia()
    expect(m.tipo('execucoes')[0]?.lista.map((x) => x.id)).toEqual(['e2', 'e3', 'e4'])
    m.a.desliga()
  })

  test('new request reacts and counts in pedeVoce; decided disappears', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    await m.rel.avanca(JUNCAO_MS)
    const c = m.conexoes[0] as Conexao
    m.aviso(c, { tipo: 'aprovacao', aprovacao: aprovacao('ap9', 'ag2') })
    await m.rel.avanca(JUNCAO_MS)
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
    m.aviso(c, { tipo: 'aprovacao', aprovacao: aprovacao('ap9', 'ag2', { versao: 'v2abcdef' }) })
    await m.rel.avanca(JUNCAO_MS)
    expect(m.enviados.filter((x) => x.tipo === 'reacao')).toHaveLength(1)
    // decided elsewhere: leaves the notch
    m.aviso(c, { tipo: 'aprovacao', aprovacao: aprovacao('ap9', 'ag2', { estado: 'aprovada' }) })
    await m.rel.avanca(JUNCAO_MS)
    const ped = m.tipo('pedidos')
    expect(ped[ped.length - 1]?.lista).toEqual([])
    m.a.desliga()
  })

  test('delivery and failure react; an execution that already arrived finished does not react', async () => {
    const m = monta()
    m.dados.execucoes = [exec('e1', 'ag1', 'rodando'), exec('e2', 'ag2', 'rodando')]
    m.a.liga()
    await esvazia()
    await m.rel.avanca(JUNCAO_MS)
    const c = m.conexoes[0] as Conexao
    m.aviso(c, { tipo: 'execucao', execucao: exec('e1', 'ag1', 'pronta') })
    m.aviso(c, { tipo: 'execucao', execucao: exec('e2', 'ag2', 'falhou', { erro: 'error secret' }) })
    m.aviso(c, { tipo: 'execucao', execucao: exec('e7', 'ag3', 'pronta') })
    await m.rel.avanca(JUNCAO_MS)
    const r = () => m.enviados.filter((x) => x.tipo === 'reacao')
    // the first goes through right away; the other waits for the right hand's interval
    expect(r()).toEqual([
      { v: 1, tipo: 'reacao', agente: 'Seiva', reacao: 'entrega', texto: 'Agent 1 finished: Job e1' },
    ])
    await m.rel.avanca(AVISO_MIN_MS)
    expect(r().at(-1)).toEqual({
      v: 1,
      tipo: 'reacao',
      agente: 'Seiva',
      reacao: 'falha',
      texto: 'Agent 2 is stuck: Job e2',
    })
    expect(JSON.stringify(r())).not.toContain('error secret')
    m.a.desliga()
  })

  test('burst: a single notice, and the next waits for the right hand interval', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    await m.rel.avanca(JUNCAO_MS)
    const c = m.conexoes[0] as Conexao
    for (let i = 0; i < 8; i++) m.aviso(c, { tipo: 'aprovacao', aprovacao: aprovacao(`ap${i}`) })
    await m.rel.avanca(JUNCAO_MS)
    const avisos = () => m.enviados.filter((x) => x.tipo === 'reacao')
    // the first right away; the rest waits and becomes a single notice, with the count of what is left
    expect(avisos()).toHaveLength(1)
    await m.rel.avanca(AVISO_MIN_MS / 2)
    expect(avisos()).toHaveLength(1)
    await m.rel.avanca(AVISO_MIN_MS / 2)
    expect(avisos()).toHaveLength(2)
    expect(JSON.stringify(avisos()[1])).toContain('Send the email (+6 novidades)')
    await m.rel.avanca(AVISO_MIN_MS * 3)
    expect(avisos()).toHaveLength(2)
    m.a.desliga()
  })

  test('the right hand goes to the notch with how many are working', async () => {
    const m = monta()
    m.dados.principal = 'ag3'
    m.dados.execucoes = [
      exec('e1', 'ag1', 'rodando'),
      exec('e2', 'ag2', 'na_fila'),
      exec('e3', 'ag4', 'esperando'),
    ]
    m.a.liga()
    await esvazia()
    await m.rel.avanca(JUNCAO_MS)
    expect(m.tipo('braco').at(-1)).toEqual({ v: 1, tipo: 'braco', nome: 'Agent 3', trabalhando: 2 })
    m.a.desliga()
  })

  test('inbox questions go into "asks you" and the inbox is re-read after messages', async () => {
    const m = monta()
    const pergunta = {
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
    m.dados.caixa = [pergunta, { ...pergunta, chave: 'ap:x', tipo: 'aprovacao', acao: undefined }]
    m.a.liga()
    await esvazia()
    await m.rel.avanca(JUNCAO_MS)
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
    const c = m.conexoes[0] as Conexao
    m.aviso(c, { tipo: 'mensagem-alterada', conversaId: 'c1', mensagem: { id: 'm1', autorTipo: 'agente' } })
    await m.rel.avanca(CAIXA_MS + JUNCAO_MS)
    expect(m.tipo('pedidos').at(-1)?.lista).toEqual([])
    m.a.desliga()
  })

  test('speak: secret does not leave; the text goes to the quick chat and the answer comes back', async () => {
    const m = monta()
    m.dados.principal = 'ag1'
    m.a.liga()
    await esvazia()
    await m.rel.avanca(JUNCAO_MS)
    const chave = ['sk-', 'proj', 'AbCdEfGhIjKl12345678'].join('')
    await m.a.falar(1, `use the key ${chave}`)
    expect(m.tipo('fala')).toEqual([{ v: 1, tipo: 'fala', n: 1, estado: 'recusada' }])
    expect(m.pedidosDeRede.some((u) => u.includes('quick-conversation'))).toBe(false)
    expect(m.registros.join(' ')).not.toContain(chave)

    await m.a.falar(2, 'Which is the most urgent?')
    expect(m.tipo('fala').at(-1)).toEqual({ v: 1, tipo: 'fala', n: 2, estado: 'enviando' })
    expect(m.corpos.at(-1)).toBe(JSON.stringify({ texto: 'Which is the most urgent?', onde: 'notch' }))
    const c = m.conexoes[0] as Conexao
    // a message from another conversation is not the answer
    m.aviso(c, {
      tipo: 'mensagem',
      conversaId: 'c9',
      mensagem: { autorTipo: 'agente', autorId: 'ag1', texto: 'other' },
    })
    m.aviso(c, {
      tipo: 'mensagem',
      conversaId: 'cr1',
      mensagem: { autorTipo: 'agente', autorId: 'ag1', texto: 'The price\nof #422.' },
    })
    await m.rel.avanca(JUNCAO_MS)
    expect(m.tipo('fala').at(-1)).toEqual({
      v: 1,
      tipo: 'fala',
      n: 2,
      estado: 'respondeu',
      texto: 'The price of #422.',
    })
    expect(m.registros.join(' ')).not.toContain('most urgent')
    m.a.desliga()
  })

  test('speaking with no answer in time becomes an error; with no right hand, an immediate error', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    await m.a.falar(1, 'hi')
    expect(m.tipo('fala')).toEqual([{ v: 1, tipo: 'fala', n: 1, estado: 'erro' }])
    m.a.desliga()

    const m2 = monta()
    m2.dados.principal = 'ag1'
    m2.a.liga()
    await esvazia()
    await m2.a.falar(5, 'hi')
    await m2.rel.avanca(FALA_MS)
    expect(m2.tipo('fala').at(-1)).toEqual({ v: 1, tipo: 'fala', n: 5, estado: 'erro' })
    m2.a.desliga()
  })

  test('the speech execution fails: the posted reason becomes the answer, without waiting for the deadline', async () => {
    const m = monta()
    m.dados.principal = 'ag1'
    m.a.liga()
    await esvazia()
    await m.a.falar(1, 'hi')
    const c = m.conexoes[0] as Conexao
    m.aviso(c, { tipo: 'execucao', execucao: exec('e1', 'ag1', 'falhou', { conversaId: 'cr1' }) })
    m.aviso(c, {
      tipo: 'mensagem',
      conversaId: 'cr1',
      mensagem: {
        autorTipo: 'agente',
        autorId: 'ag1',
        texto: '',
        partes: [{ tipo: 'erro', texto: 'Account usage limit reached' }],
      },
    })
    await m.rel.avanca(JUNCAO_MS)
    expect(m.tipo('fala').at(-1)).toEqual({
      v: 1,
      tipo: 'fala',
      n: 1,
      estado: 'respondeu',
      texto: "I couldn't reply: Account usage limit reached",
    })
    m.a.desliga()
  })

  test('the speech execution fails without a reason, or stops: error in seconds, not minutes', async () => {
    const m = monta()
    m.dados.principal = 'ag1'
    m.a.liga()
    await esvazia()
    await m.a.falar(1, 'hi')
    const c = m.conexoes[0] as Conexao
    m.aviso(c, { tipo: 'execucao', execucao: exec('e1', 'ag1', 'falhou', { conversaId: 'cr1' }) })
    await m.rel.avanca(MOTIVO_MS)
    expect(m.tipo('fala').at(-1)).toEqual({ v: 1, tipo: 'fala', n: 1, estado: 'erro' })

    await m.a.falar(2, 'again')
    m.aviso(c, { tipo: 'execucao', execucao: exec('e2', 'ag1', 'parada', { conversaId: 'cr1' }) })
    await m.rel.avanca(JUNCAO_MS)
    expect(m.tipo('fala').at(-1)).toEqual({ v: 1, tipo: 'fala', n: 2, estado: 'erro' })
    m.a.desliga()
  })

  test('the notch shows the workspace open in the app: only its team, requests and right hand', async () => {
    const m = monta()
    m.dados.workspaces = ['w1', 'w2']
    m.dados.principal = 'ag1'
    m.dados.aprovacoes = [aprovacao('ap1', 'ag1')]
    m.dados.w2 = {
      agentes: [{ id: 'bx', nome: 'Bia', pausado: false }],
      principal: 'bx',
      aprovacoes: [],
      execucoes: [exec('e9', 'bx', 'rodando', { workspaceId: 'w2' })],
    }
    m.a.liga()
    await esvazia()
    await m.rel.avanca(JUNCAO_MS)
    expect(m.tipo('braco').at(-1)?.nome).toBe('Agent 1')
    expect(m.tipo('estado').at(-1)?.pedeVoce).toBe(1)
    expect(m.tipo('esquecer')).toHaveLength(0)

    m.a.mudaWorkspace('w2')
    await m.rel.avanca(JUNCAO_MS)
    expect(m.tipo('braco').at(-1)).toEqual({ v: 1, tipo: 'braco', nome: 'Bia', trabalhando: 1 })
    // the conversation on screen was with the other workspace's right hand
    expect(m.tipo('esquecer')).toHaveLength(1)
    const estado = m.tipo('estado').at(-1)
    expect(estado?.pedeVoce).toBe(0)
    expect(estado?.time.map((a) => a.nome)).toEqual(['Bia'])
    expect(m.tipo('pedidos').at(-1)?.lista).toEqual([])

    // a new request from another workspace does not become a notice here
    const avisos = m.tipo('reacao').length
    m.aviso(m.conexoes[0] as Conexao, { tipo: 'aprovacao', aprovacao: aprovacao('ap2', 'ag2') })
    await m.rel.avanca(AVISO_MIN_MS)
    expect(m.tipo('reacao')).toHaveLength(avisos)

    // speech goes to the right hand of the open workspace
    await m.a.falar(1, 'hi')
    expect(m.pedidosDeRede.some((u) => u.endsWith('/w/w2/quick-conversation'))).toBe(true)
    expect(m.pedidosDeRede.some((u) => u.endsWith('/w/w1/quick-conversation'))).toBe(false)
    m.a.desliga()
  })

  test('connection drops: waits 1 s, redoes the snapshot and reopens, with no stale reaction', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    await m.rel.avanca(JUNCAO_MS)
    const fotos = () => m.pedidosDeRede.filter((u) => u.endsWith('/account')).length
    expect(fotos()).toBe(1)
    m.dados.aprovacoes = [aprovacao('ap5')] // arrived while it was away
    ;(m.conexoes[0] as Conexao).fecha()
    await esvazia()
    expect(m.conexoes).toHaveLength(1) // still waiting
    await m.rel.avanca(ESPERAS_MS[0] - 1)
    expect(m.conexoes).toHaveLength(1)
    await m.rel.avanca(1)
    expect(fotos()).toBe(2)
    expect(m.conexoes).toHaveLength(2)
    await m.rel.avanca(JUNCAO_MS)
    const ped = m.tipo('pedidos')
    expect(ped[ped.length - 1]?.lista.map((p) => p.id)).toEqual(['ap5'])
    expect(m.enviados.filter((x) => x.tipo === 'reacao')).toHaveLength(0)
    m.a.desliga()
  })

  test('server down: retries with growing wait and comes back when it answers', async () => {
    const m = monta()
    m.dados.falha = 503
    m.a.liga()
    await esvazia()
    expect(m.conexoes).toHaveLength(0)
    const fotos = () => m.pedidosDeRede.filter((u) => u.endsWith('/account')).length
    expect(fotos()).toBe(1)
    await m.rel.avanca(ESPERAS_MS[0])
    expect(fotos()).toBe(2)
    await m.rel.avanca(ESPERAS_MS[1] - 1)
    expect(fotos()).toBe(2)
    await m.rel.avanca(1)
    expect(fotos()).toBe(3)
    m.dados.falha = 0
    await m.rel.avanca(ESPERAS_MS[2])
    expect(m.conexoes).toHaveLength(1)
    expect(m.registros.some((r) => r.includes('no server'))).toBe(true)
    m.a.desliga()
  })

  test('Mac sleeping and waking: redoes the connection and snapshot right away', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    const primeira = m.conexoes[0] as Conexao
    // it slept: the connection was left half open, nothing arrives or drops
    await m.rel.avanca(20_000)
    m.dados.execucoes = [exec('ex1', 'ag1', 'rodando')]
    m.a.acordou()
    await esvazia()
    expect(primeira.signal.aborted).toBe(true)
    expect(m.conexoes).toHaveLength(2)
    await m.rel.avanca(JUNCAO_MS)
    const ex = m.tipo('execucoes')
    expect(ex[ex.length - 1]?.lista[0]?.id).toBe('ex1')
    m.a.desliga()
  })

  test('connection silent for 70 s is taken as dead and redone', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    await m.rel.avanca(SEM_DADO_MS - 1000)
    // a ping renews the deadline
    ;(m.conexoes[0] as Conexao).manda('event: ping\ndata: {}\n\n')
    await esvazia()
    await m.rel.avanca(SEM_DADO_MS - 1000)
    expect(m.conexoes).toHaveLength(1)
    await m.rel.avanca(1000)
    await m.rel.avanca(ESPERAS_MS[0])
    expect(m.conexoes).toHaveLength(2)
    expect(m.registros.some((r) => r.includes('went quiet'))).toBe(true)
    m.a.desliga()
  })

  test('the server says reload: new snapshot', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    const c = m.conexoes[0] as Conexao
    m.dados.execucoes = [exec('ex2', 'ag3', 'rodando')]
    c.manda('event: recarregar\ndata: {}\n\n')
    await esvazia()
    await m.rel.avanca(ESPERAS_MS[0])
    expect(m.conexoes).toHaveLength(2)
    await m.rel.avanca(JUNCAO_MS)
    const ex = m.tipo('execucoes')
    expect(ex[ex.length - 1]?.lista[0]?.id).toBe('ex2')
    m.a.desliga()
  })

  test('no login (account without a person): does not open a connection and looks again later', async () => {
    const m = monta()
    m.dados.pessoa = false
    m.a.liga()
    await esvazia()
    expect(m.conexoes).toHaveLength(0)
    m.dados.pessoa = true
    await m.rel.avanca(ESPERAS_MS[0])
    expect(m.conexoes).toHaveLength(1)
    m.a.desliga()
  })

  test('turns off: closes the connection, cancels the waits and does not reopen', async () => {
    const m = monta()
    m.a.liga()
    await esvazia()
    const c = m.conexoes[0] as Conexao
    m.a.desliga()
    await esvazia()
    expect(c.signal.aborted).toBe(true)
    expect(m.rel.pendentes).toBe(0)
    await m.rel.avanca(60_000)
    expect(m.conexoes).toHaveLength(1)
    expect(m.a.ligado).toBe(false)
    // turning on again starts from scratch
    m.a.liga()
    await esvazia()
    expect(m.conexoes).toHaveLength(2)
    m.a.desliga()
  })

  test('paused agent stays out; a notice of an uninteresting type sends nothing', async () => {
    const m = monta()
    m.dados.agentes[1] = { id: 'ag2', nome: 'Agent 2', pausado: true }
    m.a.liga()
    await esvazia()
    await m.rel.avanca(JUNCAO_MS)
    expect(m.tipo('estado')[0]?.time.map((x) => x.id)).not.toContain('ag2')
    const n = m.enviados.length
    m.aviso(m.conexoes[0] as Conexao, { tipo: 'mensagem', conversaId: 'c1', mensagem: { texto: 'hi' } })
    await m.rel.avanca(JUNCAO_MS * 2)
    expect(m.enviados.length).toBe(n)
    m.a.desliga()
  })
})

describe('current step', () => {
  test('the running one; otherwise the last; otherwise the title; no line breaks', () => {
    expect(
      passoAtual({
        titulo: 't',
        passos: [
          { texto: 'a', estado: 'feito', em: 1 },
          { texto: 'b\nc', estado: 'rodando', em: 2 },
          { texto: 'd', estado: 'feito', em: 3 },
        ],
      }),
    ).toBe('b c')
    expect(passoAtual({ titulo: 't', passos: [{ texto: 'z', estado: 'feito', em: 1 }] })).toBe('z')
    expect(passoAtual({ titulo: 'Title', passos: [] })).toBe('Title')
    expect(passoAtual({ titulo: '', passos: [] })).toBe('Trabalhando')
  })
})
