import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { type Notice, timezoneHour } from '@broto/types'
import { explain, next, validate } from '@broto/types/cron'
import { temporaryFolder } from '@broto/types/temporary'
import { AccountError, classifyCliOutput } from './accountError'
import { Engine } from './engine'
import { summaryOf } from './engine/common'
import { asTheComputer } from './engine/context'
import { DecisionError } from './engine/control'
import type { Provider } from './history'
import { demo } from './providers/demo'
import { tool } from './tools'
import { inside } from './tools/common'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

function prepare(provider?: Provider, extra: Partial<ConstructorParameters<typeof Engine>[0]> = {}) {
  const dataDir = temporaryFolder('broto-')
  folders.push(dataDir)
  const db = new Db()
  const p = db.createPerson('a@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const notices: Notice[] = []
  const engine = new Engine({
    db,
    dataDir,
    avisa: (_w, a) => notices.push(a),
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    ...(provider ? { provedorDe: () => provider } : {}),
    ...extra,
  })
  const agent = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { comandos: 'escrever' },
    responsavelId: p.id,
  })
  const conversation = engine.direct(w.id, p.id, agent)
  const request = (text: string) => {
    db.createMessage({ conversaId: conversation.id, autorTipo: 'person', autorId: p.id, texto: text })
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: agent.id,
      conversaId: conversation.id,
      pedido: text,
    })
    engine.enqueue(e)
    return e
  }
  return {
    db,
    p,
    w,
    motor: engine,
    agente: agent,
    conversa: conversation,
    avisos: notices,
    pede: request,
    dataDir,
  }
}

describe('motor', () => {
  test('answers without tools', async () => {
    const { db, motor, conversa, pede } = prepare()
    const e = pede('oi')
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('ready')
    const ms = db.messages(conversa.id)
    expect(ms.at(-1)?.autorTipo).toBe('agent')
  })

  test('escreve um arquivo e entrega', async () => {
    const { db, motor, conversa, pede, w } = prepare()
    pede('escreva um relatório da semana')
    await motor.idle()
    const lastOne = db.messages(conversa.id).at(-1)
    expect(lastOne?.partes.some((x) => x.tipo === 'delivery')).toBe(true)
    expect(lastOne?.partes.some((x) => x.tipo === 'steps')).toBe(true)
    expect(db.deliveries(w.id)).toHaveLength(1)
  })

  test('a command asks for approval and continues after ok', async () => {
    const { db, motor, conversa, pede, p, w, agente } = prepare()
    const e = pede('rode `echo ola-broto`')
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('waiting')
    expect(db.agent(agente.id)?.estado).toBe('waiting')
    const [app] = db.approvals(w.id, 'pending')
    expect(app?.ferramenta).toBe('rodar_comando')
    motor.decide(app?.id ?? '', 'approved', p.id)
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('ready')
    expect(db.messages(conversa.id).at(-1)?.texto).toContain('ola-broto')
  })

  test('autonomy: the reason goes in the ok request; autonomous does not ask; denying blocks without asking', async () => {
    const { db, motor, pede, w, agente } = prepare()
    pede('rode `echo um`')
    await motor.idle()
    const [app] = db.approvals(w.id, 'pending')
    expect(app?.motivo).toBe('O workspace está no modo Equilibrado (risco alto)')
    expect(app?.liberavel).toBe(true)

    const st = db.createDepartment(w.id, { nome: 'Produto', cor: 'bleu' })
    db.updateDepartment(st.id, { autonomia: { modo: 'autonomo', regras: [], temporario: null } })
    db.updateAgent(agente.id, { setorId: st.id })
    const e2 = pede('rode `echo dois`')
    await motor.idle()
    expect(db.getRun(e2.id)?.estado).toBe('ready')
    expect(db.approvals(w.id, 'pending')).toHaveLength(1)

    db.updateAgent(agente.id, {
      autonomia: { modo: null, regras: [{ alvo: 'cat:comandos', decisao: 'negar' }], temporario: null },
    })
    const e3 = pede('rode `echo tres`')
    await motor.idle()
    expect(db.getRun(e3.id)?.estado).toBe('ready')
    expect(db.approvals(w.id, 'pending')).toHaveLength(1)
    expect(db.getRun(e3.id)?.passos.some((x) => x.texto.endsWith('(bloqueado)'))).toBe(true)
  })

  test('a refusal reaches the agent', async () => {
    const { db, motor, pede, p, w } = prepare()
    const e = pede('rode `rm -rf /`')
    await motor.idle()
    const [app] = db.approvals(w.id, 'pending')
    motor.decide(app?.id ?? '', 'declined', p.id)
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('ready')
    expect(db.getRun(e.id)?.passos.some((x) => x.estado === 'falhou')).toBe(true)
  })

  test('a forgotten approval expires, with no person, and records where it was decided', async () => {
    const { db, motor, pede, p, w } = prepare()
    const ws = db.workspace(w.id)
    if (ws)
      db.updateWorkspace(w.id, {
        ajustes: { ...ws.ajustes, autonomia: { ...ws.ajustes.autonomia, expiraEm: 10 } },
      })
    const e = pede('rode `echo um`')
    await motor.idle()
    const [app] = db.approvals(w.id, 'pending')
    motor.verifyDeadlines((app?.criadoEm ?? 0) + 11 * 60_000)
    const exp = db.approval(app?.id ?? '')
    expect(exp?.estado).toBe('expired')
    expect(exp?.decididaPor).toBeNull()
    expect(exp?.expiradaEm).toBe((app?.criadoEm ?? 0) + 11 * 60_000)
    expect(motor.decide(app?.id ?? '', 'approved', p.id)).toBeNull()
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('ready')

    pede('rode `echo dois`')
    await motor.idle()
    const [app2] = db.approvals(w.id, 'pending')
    expect(motor.decide(app2?.id ?? '', 'approved', p.id, 'phone')?.decididaOnde).toBe('phone')
  })

  test('the demo looks only at the request, not the previous conversation', async () => {
    const { db, motor, pede, w, p, conversa } = prepare()
    db.createMessage({ conversaId: conversa.id, autorTipo: 'person', autorId: p.id, texto: 'rode `ls`' })
    pede('oi de novo')
    await motor.idle()
    expect(db.approvals(w.id)).toHaveLength(0)
  })

  test('without command access, the tool does not even appear', async () => {
    const { db, motor, pede, agente, w } = prepare()
    db.updateAgent(agente.id, { acessos: { ...agente.acessos, comandos: 'nenhum' } })
    pede('rode `ls`')
    await motor.idle()
    expect(db.approvals(w.id)).toHaveLength(0)
  })

  describe('conversation reductions (#561)', () => {
    const capture = () => {
      const seen: string[][] = []
      const provider: Provider = {
        responde: async (p) => {
          seen.push(p.ferramentas.map((f) => f.nome))
          return { texto: 'ok', chamadas: [], uso: { entrada: 0, saida: 0 } }
        },
      }
      return { vistas: seen, provedor: provider }
    }

    test('commands removed in this conversation: the run does not have the tool', async () => {
      const { vistas, provedor } = capture()
      const { db, motor, pede, agente, conversa, p } = prepare(provedor)
      pede('oi')
      await motor.idle()
      expect(vistas.at(-1)).toContain('rodar_comando')
      db.reduceConversation(conversa.id, agente.id, 'comandos', 'nenhum', p.id)
      pede('rode `ls`')
      await motor.idle()
      expect(vistas.at(-1)).not.toContain('rodar_comando')
    })

    test('without reading the reductions, nothing passes', async () => {
      const { vistas, provedor } = capture()
      const { db, motor, pede } = prepare(provedor)
      db.conversationReductions = () => {
        throw new Error('banco fora')
      }
      pede('rode `ls`')
      await motor.idle()
      expect(vistas.at(-1)).not.toContain('rodar_comando')
    })
  })

  test('a provider error becomes an error message', async () => {
    const { db, motor, conversa, pede, agente } = prepare({
      responde: async () => {
        throw new Error('sem rede')
      },
    })
    const e = pede('oi')
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('failed')
    expect(db.messages(conversa.id).at(-1)?.partes[0]).toEqual({ tipo: 'error', texto: 'sem rede' })
    expect(db.agent(agente.id)?.estado).toBe('failed')
  })

  test('an overdue routine fires and schedules the next', async () => {
    const { db, motor, agente, w } = prepare()
    const r = db.createRoutine({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Resumo',
      quando: '0 8 * * *',
      instrucao: 'oi',
      proximaEm: 1,
    })
    motor.verifyRoutines(Date.now())
    await motor.idle()
    const after = db.routine(r.id)
    expect(after?.ultimoEstado).toBe('ready')
    expect((after?.proximaEm ?? 0) > Date.now()).toBe(true)
  })

  test('a one-off return turns off after running', async () => {
    const { db, motor, agente, w } = prepare()
    const r = db.createRoutine({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Volta',
      quando: 'once',
      instrucao: 'oi',
      proximaEm: 1,
    })
    motor.verifyRoutines(Date.now())
    await motor.idle()
    expect(db.routine(r.id)?.ativa).toBe(false)
  })
})

describe('ferramentas', () => {
  test("path does not leave the agent's folder", () => {
    expect(() => inside('/tmp/a', '../b')).toThrow()
    expect(inside('/tmp/a', 'x/y.md')).toBe('/tmp/a/x/y.md')
  })
})

describe('cron', () => {
  test('next daily trigger', () => {
    const base = Date.UTC(2026, 0, 1, 10, 0)
    expect(new Date(next('30 8 * * *', base, 'UTC')).toISOString()).toBe('2026-01-02T08:30:00.000Z')
  })
  test('respeita o fuso', () => {
    const base = Date.UTC(2026, 0, 1, 0, 0)
    expect(new Date(next('0 9 * * *', base, 'America/Sao_Paulo')).toISOString()).toBe(
      '2026-01-01T12:00:00.000Z',
    )
  })
  test('business days', () => {
    const saturday = Date.UTC(2026, 0, 3, 12, 0)
    expect(new Date(next('0 9 * * 1-5', saturday, 'UTC')).getUTCDay()).toBe(1)
  })
  test('valida e descreve', () => {
    expect(validate('0 9 * * 1-5')).toBeNull()
    expect(validate('99 * * * *')).not.toBeNull()
    expect(explain('0 9 * * 1-5')).toBe('Monday to Friday at 09:00')
    expect(explain('*/15 * * * *')).toBe('every 15 min')
    expect(explain('0 14 * * 2,4')).toBe('Tuesdays and Thursdays, at 14:00')
    expect(explain('5 4 1 2 *')).toBe('at a custom time')
  })

  test('memorizing stores and enters the system the next time', async () => {
    const { db, motor, agente, conversa, pede } = prepare()
    pede('lembre que o relatório sai toda sexta')
    await motor.idle()
    const ms = db.memories(agente.id)
    expect(ms.map((m) => m.texto)).toEqual(['O relatório sai toda sexta'])
    const lastOne = db.messages(conversa.id).at(-1)
    expect(lastOne?.partes.some((p) => p.tipo === 'memory')).toBe(true)
    let system = ''
    const spy: Provider = {
      async responde(p) {
        system = p.sistema
        return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    const m2 = prepare(spy)
    m2.db.createMemory({
      workspaceId: m2.w.id,
      agenteId: m2.agente.id,
      texto: 'Prefere tabelas',
      origem: 'person',
    })
    m2.pede('oi')
    await m2.motor.idle()
    expect(system).toContain('Prefere tabelas')
  })

  test('brain: the agent writes, searches and sees the index in the system', async () => {
    const { db, motor, conversa, pede, w } = prepare()
    pede('documente no cérebro que o deploy é às sextas')
    await motor.idle()
    const [pg] = db.pages(w.id)
    expect(pg?.autorTipo).toBe('agent')
    expect(pg?.corpo).toContain('deploy')
    expect(
      db
        .messages(conversa.id)
        .at(-1)
        ?.partes.some((x) => x.tipo === 'page'),
    ).toBe(true)
    expect(pg?.tipo).toBe('licao')
    expect(pg?.estado).toBe('active')
    expect(pg?.corpo).toContain('## Cause')
    pede('o que diz o cérebro sobre deploy?')
    await motor.idle()
    expect(db.messages(conversa.id).at(-1)?.texto).toContain(pg?.slug ?? '?')
    let system = ''
    const spy: Provider = {
      async responde(p) {
        system = p.sistema
        return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    const m2 = prepare(spy)
    m2.db.createPage({
      workspaceId: m2.w.id,
      slug: 'clientes',
      titulo: 'Clientes da casa',
      corpo: '',
      autorTipo: 'person',
      autorId: m2.p.id,
    })
    m2.pede('oi')
    await m2.motor.idle()
    expect(system).toContain('Team brain (1 notes')
    expect(system).toContain('clientes')
    expect(system).not.toContain('Clientes da casa')
  })

  test('brain: review, section, department and what never enters', async () => {
    const { db, agente, w } = prepare()
    const ctx = {
      db,
      agente: db.agent(agente.id) as never,
      execucao: {} as never,
      pasta: '',
      avisa: () => {},
      partes: [],
      enfileira: () => {},
    }
    const exec = (name: string, a: Record<string, unknown>) =>
      (tool(name) as NonNullable<ReturnType<typeof tool>>).executa(ctx, a)
    // regra pede revisão: nasce sugerida
    const r1 = await exec('escrever_nota', {
      tipo: 'regra',
      titulo: 'Desconto máximo',
      resumo: 'Ninguém dá mais de 10% sem o financeiro',
      corpo: '## Regra\n\nNo máximo 10%.',
    })
    expect(String(r1)).toContain('reviews')
    const suggested = db.pageBySlug(w.id, 'desconto-maximo')
    expect(suggested?.estado).toBe('suggested')
    expect(suggested?.corpo).toContain('## Why it exists')
    // segredo não entra
    await expect(
      exec('escrever_nota', {
        tipo: 'licao',
        titulo: 'Chave',
        resumo: 'x',
        corpo: 'a senha: hunter2abc',
      }),
    ).rejects.toThrow('password')
    // empresa não escreve: só pessoas
    await expect(
      exec('escrever_nota', { tipo: 'empresa', titulo: 'A', resumo: 'b', corpo: '' }),
    ).rejects.toThrow('only people')
    // lê só a seção pedida
    db.createPage({
      workspaceId: w.id,
      slug: 'deploy',
      titulo: 'Deploy',
      tipo: 'processo',
      resumo: 'Como subir',
      corpo: '## Quando usar\n\nSempre.\n\n## Passo a passo\n\n1. Rodar testes\n2. Subir',
      autorTipo: 'person',
      autorId: null,
    })
    const sec = String(await exec('ler_nota', { nota: 'deploy', secao: 'passo' }))
    expect(sec).toContain('Rodar testes')
    expect(sec).not.toContain('Sempre.')
    // nota de outro setor não aparece para o agente
    const s = db.createDepartment(w.id, { nome: 'Vendas', cor: 'ouro' })
    const other = db.pageBySlug(w.id, 'deploy')
    db.updatePage(other?.id ?? '', { setorId: s.id, editorTipo: 'person', editorId: null })
    expect(String(await exec('buscar_cerebro', { consulta: 'deploy' }))).toContain('Nothing in the brain')
  })

  test('team rules enter whole even without the brain, and the agent only proposes changes to them', async () => {
    let system = ''
    const spy: Provider = {
      async responde(p) {
        system = p.sistema
        return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    const { db, agente, w, p, pede, motor } = prepare(spy)
    db.updateAgent(agente.id, { acessos: { ...agente.acessos, wiki: 'nenhum' } })
    const rule = db.createPage({
      workspaceId: w.id,
      slug: 'commits',
      titulo: 'Commits',
      corpo: 'Commit sem citar IA e no formato tipo(escopo).',
      sempre: true,
      autorTipo: 'person',
      autorId: p.id,
    })
    pede('oi')
    await motor.idle()
    expect(system).toContain('Team rules')
    expect(system).toContain('Commit sem citar IA e no formato tipo(escopo).')
    expect(system).not.toContain('Cérebro do time')
    db.updateAgent(agente.id, { acessos: { ...agente.acessos, wiki: 'escrever' } })
    const ctx = {
      db,
      agente: db.agent(agente.id) as never,
      execucao: {} as never,
      pasta: '',
      avisa: () => {},
      partes: [],
      enfileira: () => {},
    }
    const r = await (tool('escrever_nota') as NonNullable<ReturnType<typeof tool>>).executa(ctx, {
      tipo: 'licao',
      titulo: 'Commits',
      resumo: 'Pode citar IA',
      corpo: 'Pode citar IA.',
      nota: 'commits',
    })
    expect(String(r)).toContain('reviews')
    const after = db.page(rule.id)
    expect(after?.corpo).toBe('Commit sem citar IA e no formato tipo(escopo).')
    expect(after?.proposta?.corpo).toContain('Pode citar IA.')
  })

  test('a stuck provider times out and the fallback brain answers', async () => {
    let seenSignal: AbortSignal | undefined
    const locked: Provider = {
      responde: (p) =>
        new Promise((_, inIn) => {
          seenSignal = p.sinal
          p.sinal?.addEventListener('abort', () => inIn(new Error('abortado')))
        }),
    }
    const { db, motor, agente, conversa, pede } = prepare(undefined, {
      tempoProvedorMs: 40,
      provedorDe: (a) => (a.provedor === 'anthropic' ? locked : demo()),
    })
    db.updateAgent(agente.id, {
      provedor: 'anthropic',
      modelo: 'claude-sonnet-5-5',
      reserva: { provedor: 'demo', modelo: 'demo' },
    })
    pede('oi')
    await motor.idle()
    expect(seenSignal?.aborted).toBe(true)
    const lastOne = db.messages(conversa.id).at(-1)
    expect(lastOne?.partes.some((p) => p.tipo === 'error')).toBe(false)
    expect(JSON.stringify(lastOne?.partes.find((p) => p.tipo === 'steps'))).toContain('reserva')
  })

  describe('retry on provider error', () => {
    const exec = async (errors: string[], options: { reserva?: boolean } = {}) => {
      let calls = 0
      const waits: number[] = []
      const flaky: Provider = {
        async responde(p) {
          calls++
          const msg = errors[calls - 1]
          if (msg) throw new Error(msg)
          return demo().responde(p)
        },
      }
      const { db, motor, agente, conversa, pede } = prepare(undefined, {
        provedorDe: () => flaky,
        repeticao: { repeticoes: 2, recuoMs: 100, recuoMaxMs: 1000 },
        dorme: async (ms) => {
          waits.push(ms)
        },
      })
      if (options.reserva) db.updateAgent(agente.id, { reserva: { provedor: 'demo', modelo: 'demo' } })
      pede('oi')
      await motor.idle()
      const lastOne = db.messages(conversa.id).at(-1)
      const steps = JSON.stringify(lastOne?.partes.find((p) => p.tipo === 'steps') ?? '')
      return { chamadas: calls, esperas: waits, ultima: lastOne, passos: steps }
    }

    test('429 and 503 retry with backoff and the run finishes', async () => {
      const r = await exec(['429 rate limit', '503 unavailable'])
      expect(r.chamadas).toBe(3)
      expect(r.esperas.length).toBe(2)
      expect(r.esperas[1] ?? 0).toBeGreaterThan(r.esperas[0] ?? 0)
      expect(r.ultima?.partes.some((p) => p.tipo === 'error')).toBe(false)
      expect(r.passos).toContain('tentativa 1 de 2')
      expect(r.passos).toContain('tentativa 2 de 2')
      expect(r.passos).toContain('429')
    })

    test('erro de rede repete', async () => {
      const r = await exec(['fetch failed'])
      expect(r.chamadas).toBe(2)
    })

    test('401 and 400 do not retry', async () => {
      for (const msg of ['401 unauthorized', '400 bad request']) {
        const r = await exec([msg, msg, msg])
        expect(r.chamadas).toBe(1)
        expect(r.esperas.length).toBe(0)
      }
    })

    test('past the attempt cap: fails after 3 calls', async () => {
      const r = await exec(['503', '503', '503', '503'])
      expect(r.chamadas).toBe(3)
      expect(r.esperas.length).toBe(2)
    })

    test('retries on the same provider before going to the fallback', async () => {
      const r = await exec(['503', '503', '503'], { reserva: true })
      expect(r.chamadas).toBeGreaterThanOrEqual(3)
      expect(r.passos).toContain('tentativa 2 de 2')
    })
  })

  describe('reserva de modeloReserva e conta', () => {
    test('stores the fallback account, provider and model on the run', async () => {
      const { db, motor, agente, pede } = prepare()
      db.updateAgent(agente.id, {
        provedor: 'anthropic',
        modelo: 'claude-sonnet-5-5',
        modeloReserva: [{ provedor: 'demo', modelo: 'demo-reserva', contaId: 'conta-1' }],
      })
      const e = pede('oi')
      await motor.idle()
      const x = db.getRun(e.id)
      expect(x?.contaId).toBe('conta-1')
      expect(x?.provedor).toBe('demo')
      expect(x?.modelo).toBe('demo-reserva')
    })

    test('the never policy does not switch', async () => {
      const { db, motor, agente, conversa, pede } = prepare()
      db.updateAgent(agente.id, {
        provedor: 'anthropic',
        modelo: 'claude-sonnet-5-5',
        modeloReserva: [{ provedor: 'demo', modelo: 'demo', contaId: 'conta-1' }],
        politicaTroca: 'never',
      })
      const e = pede('oi')
      await motor.idle()
      expect(db.getRun(e.id)?.contaId).toBeNull()
      expect(
        db
          .messages(conversa.id)
          .at(-1)
          ?.partes.some((p) => p.tipo === 'error'),
      ).toBe(true)
    })

    test('somente local pula reserva de nuvem e nunca grava a conta dela', async () => {
      const { db, motor, agente, pede } = prepare()
      db.updateAgent(agente.id, {
        provedor: 'ollama',
        modelo: 'llama3',
        somenteLocal: true,
        modeloReserva: [{ provedor: 'anthropic', modelo: 'claude-sonnet-5-5', contaId: 'nuvem-1' }],
      })
      const e = pede('oi')
      await motor.idle()
      const x = db.getRun(e.id)
      expect(x?.contaId).toBeNull()
      expect(x?.provedor).not.toBe('anthropic')
    })
  })

  test('fallback brain steps in when the main one fails', async () => {
    const broken: Provider = {
      async responde() {
        throw new Error('fora do ar')
      },
    }
    const { db, motor, agente, conversa, pede } = prepare()
    // o principal é anthropic sem chave: falha ao montar; a reserva é a demonstração
    db.updateAgent(agente.id, {
      provedor: 'anthropic',
      modelo: 'claude-sonnet-5-5',
      reserva: { provedor: 'demo', modelo: 'demo' },
    })
    pede('oi')
    await motor.idle()
    const lastOne = db.messages(conversa.id).at(-1)
    expect(lastOne?.autorTipo).toBe('agent')
    expect(lastOne?.partes.some((p) => p.tipo === 'error')).toBe(false)
    const steps = lastOne?.partes.find((p) => p.tipo === 'steps')
    expect(JSON.stringify(steps)).toContain('reserva')
    // sem reserva, a falha vira erro na conversa
    const m2 = prepare(broken)
    m2.pede('oi')
    await m2.motor.idle()
    expect(
      m2.db
        .messages(m2.conversa.id)
        .at(-1)
        ?.partes.some((p) => p.tipo === 'error'),
    ).toBe(true)
  })

  test('a local agent never falls back to the cloud: zero calls, on both paths', async () => {
    for (const [path, localOnly] of [
      ['montar', false],
      ['executar', false],
      ['montar', true],
      ['executar', true],
    ] as const) {
      let cloudCalls = 0
      let cloudProviders = 0
      const cloud: Provider = {
        async responde() {
          cloudCalls++
          return { texto: 'nuvem', chamadas: [], uso: { entrada: 1, saida: 1 } }
        },
      }
      const { db, motor, agente, conversa, pede } = prepare(undefined, {
        provedorDe: (a) => {
          if (a.provedor === 'anthropic') {
            cloudProviders++
            return cloud
          }
          if (path === 'montar') throw new Error('runtime local fora do ar')
          return {
            async responde() {
              throw new Error('runtime local caiu')
            },
          }
        },
      })
      db.updateAgent(agente.id, {
        provedor: 'ollama',
        modelo: 'llama3.2',
        somenteLocal: localOnly,
        reserva: { provedor: 'anthropic', modelo: 'claude-sonnet-5-5' },
      })
      const exec = pede('oi')
      await motor.idle()
      expect(cloudCalls).toBe(0)
      expect(cloudProviders).toBe(0)
      const lastOne = db.messages(conversa.id).at(-1)
      expect(lastOne?.partes.some((p) => p.tipo === 'error')).toBe(true)
      expect(JSON.stringify(db.getRun(exec.id)?.passos)).toContain('Bloqueei a troca para a nuvem')
    }
  })

  test('the main agent gets the team news in the turn, not in the system', async () => {
    // a execução da Seiva também roda; guarda todos os pedidos e olha o do agente principal
    const systems: string[] = []
    const turns: string[] = []
    const spy: Provider = {
      async responde(p) {
        systems.push(p.sistema)
        const t = p.turnos[0]
        if (t?.papel === 'usuario') turns.push(t.texto)
        return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    const { db, w, motor, agente, pede, p } = prepare(spy)
    const seiva = db.createAgent(w.id, {
      nome: 'Seiva',
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: p.id,
    })
    db.updateWorkspace(w.id, { ajustes: { principalId: agente.id } })
    db.createRun({ workspaceId: w.id, agenteId: seiva.id, pedido: 'x', titulo: 'Fechar custos' })
    pede('o que há de novo?')
    await motor.idle()
    const system = systems.find((x) => x.includes('agente principal')) ?? ''
    // o sistema fica estável entre execuções (cabe no cache): nada de hora nem novidades nele
    expect(system).not.toContain('Fechar custos')
    expect(system).not.toMatch(/\d{2}:\d{2}/)
    const turn = turns.find((x) => x.includes('o que há de novo')) ?? ''
    expect(turn).toContain('Seiva: Fechar custos')
    expect(turn).toContain('Now:')
  })
})

describe('communication between agents', () => {
  const withSeiva = (x: ReturnType<typeof prepare>) =>
    x.db.createAgent(x.w.id, {
      nome: 'Seiva',
      funcao: 'Braço direito',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      acessos: { comandos: 'escrever' },
      responsavelId: x.p.id,
    })

  test('the answer goes back to whoever asked, who continues where they left off', async () => {
    const x = prepare()
    const seiva = withSeiva(x)
    const e = x.pede('peça à Seiva para rode `echo da-seiva`')
    await x.motor.idle()
    // Seiva precisa de ok para o comando: a delegação fica esperando informação
    const [d] = x.db.originDelegations(e.id)
    expect(d?.paraAgenteId).toBe(seiva.id)
    expect(d?.estado).toBe('needs_info')
    expect(x.db.getRun(e.id)?.estado).toBe('waiting')
    const [app] = x.db.approvals(x.w.id, 'pending')
    x.motor.decide(app?.id ?? '', 'approved', x.p.id)
    await x.motor.idle()
    expect(x.db.delegation(d?.id ?? '')?.estado).toBe('completed')
    expect(x.db.delegation(d?.id ?? '')?.resultado).toContain('da-seiva')
    expect(x.db.getRun(e.id)?.estado).toBe('ready')
    const lastOne = x.db.messages(x.conversa.id).at(-1)
    expect(lastOne?.autorId).toBe(x.agente.id)
    expect(lastOne?.texto).toContain('Reply from Seiva')
  })

  test('a cycle and a nonexistent agent come back as an error, without stalling', async () => {
    const x = prepare()
    withSeiva(x)
    const e = x.pede('peça ao Zeca para olhar o deploy')
    await x.motor.idle()
    expect(x.db.getRun(e.id)?.estado).toBe('ready')
    expect(x.db.messages(x.conversa.id).at(-1)?.texto).toContain('there is no agent named Zeca')
    // Seiva, a pedido de Teo, tenta pedir de volta ao Teo
    const e2 = x.pede('peça à Seiva para pedir ao Teo que veja os testes')
    await x.motor.idle()
    const [d] = x.db.originDelegations(e2.id)
    expect(d?.estado).toBe('completed')
    expect(d?.resultado).toContain('is already waiting for you')
    expect(x.db.getRun(e2.id)?.estado).toBe('ready')
  })

  test('deadline passed: whoever asked keeps knowing no answer came', async () => {
    const x = prepare()
    withSeiva(x)
    const e = x.pede('peça à Seiva para rode `echo demora`')
    await x.motor.idle()
    const [d] = x.db.originDelegations(e.id)
    x.motor.verifyDeadlines((d?.prazoEm ?? 0) + 1)
    await x.motor.idle()
    expect(x.db.delegation(d?.id ?? '')?.estado).toBe('expired')
    expect(x.db.getRun(d?.execucaoId ?? '')?.estado).toBe('stopped')
    expect(x.db.getRun(e.id)?.estado).toBe('ready')
    expect(x.db.messages(x.conversa.id).at(-1)?.texto).toContain('did not reply in time')
  })

  test('stopping whoever asked cancels whoever was working for them', async () => {
    const x = prepare()
    withSeiva(x)
    const e = x.pede('peça à Seiva para rode `echo x`')
    await x.motor.idle()
    const [d] = x.db.originDelegations(e.id)
    x.motor.target(e.id)
    expect(x.db.delegation(d?.id ?? '')?.estado).toBe('canceled')
    expect(x.db.getRun(d?.execucaoId ?? '')?.estado).toBe('stopped')
    expect(x.db.approvals(x.w.id, 'pending')).toHaveLength(0)
  })

  test('a person stopping leaves a line in the conversation, before and after the agent wrote', async () => {
    const x = prepare()
    const early = x.pede('oi')
    x.motor.target(early.id, x.p.id)
    const first = x.db.messages(x.conversa.id).at(-1)
    expect(first?.autorTipo).toBe('system')
    expect(first?.partes).toEqual([
      { tipo: 'stopped', runId: early.id, agentId: x.agente.id, personId: x.p.id, askerId: x.p.id },
    ])
    expect(first?.texto).toContain('Ana')
    expect(first?.texto).toContain('Teo')

    const late = x.pede('rode `echo x`')
    await x.motor.idle()
    const written = x.db.messages(x.conversa.id).filter((m) => m.execucaoId === late.id)
    expect(written.length).toBeGreaterThan(0)
    x.motor.target(late.id, x.p.id)
    const after = x.db.messages(x.conversa.id)
    expect(after.filter((m) => m.execucaoId === late.id && m.autorTipo === 'agent')).toHaveLength(
      written.length,
    )
    expect(after.at(-1)?.partes[0]).toMatchObject({ tipo: 'stopped', runId: late.id })
  })

  test('the stop line stays in the thread of the work', () => {
    const x = prepare()
    const root = x.db.createMessage({
      conversaId: x.conversa.id,
      autorTipo: 'person',
      autorId: x.p.id,
      texto: 'oi',
    })
    const e = x.db.createRun({
      workspaceId: x.w.id,
      agenteId: x.agente.id,
      conversaId: x.conversa.id,
      threadId: root.id,
      pessoaId: x.p.id,
      pedido: 'oi',
    })
    x.motor.target(e.id, x.p.id)
    expect(x.db.stoppedMessage(x.conversa.id, e.id)?.threadId).toBe(root.id)
  })

  test('work that did not come from a person request cannot be asked again', () => {
    const x = prepare()
    const e = x.db.createRun({
      workspaceId: x.w.id,
      agenteId: x.agente.id,
      conversaId: x.conversa.id,
      pedido: 'oi',
      outsideOrigin: true,
    })
    x.motor.target(e.id, x.p.id)
    expect(x.db.messages(x.conversa.id).at(-1)?.partes[0]).toMatchObject({ tipo: 'stopped', askerId: null })
  })

  test('a stop without a person, or a second stop, writes no line', async () => {
    const x = prepare()
    const e = x.pede('oi')
    x.motor.target(e.id)
    x.motor.target(e.id, x.p.id)
    expect(x.db.messages(x.conversa.id).filter((m) => m.autorTipo === 'system')).toHaveLength(0)
  })
})

describe('resilience', () => {
  test('temporary error: waits and tries again, with no error message', async () => {
    let n = 0
    const unstable: Provider = {
      async responde() {
        n++
        if (n === 1) throw new Error('429 rate limit')
        return { texto: 'Voltei.', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    // sem repetição na chamada: o erro vai para a fila da execução
    const x = prepare(unstable, { repeticao: { repeticoes: 0, recuoMs: 0, recuoMaxMs: 0 } })
    const e = x.pede('oi')
    await x.motor.idle()
    const wait = x.db.getRun(e.id)
    expect(wait?.estado).toBe('queued')
    expect(wait?.tentativas).toBe(1)
    expect(x.db.messages(x.conversa.id).at(-1)?.autorTipo).toBe('person')
    x.db.updateRun(e.id, { tentarEm: Date.now() - 1 })
    x.motor.enqueue()
    await x.motor.idle()
    expect(x.db.getRun(e.id)?.estado).toBe('ready')
    expect(x.db.messages(x.conversa.id).at(-1)?.texto).toBe('Voltei.')
  })

  test('an error that does not pass: fails right away', async () => {
    const x = prepare({
      async responde() {
        throw new Error('chave inválida')
      },
    })
    const e = x.pede('oi')
    await x.motor.idle()
    expect(x.db.getRun(e.id)?.estado).toBe('failed')
  })

  test('automatic work has a per-workspace cap: the rest waits its turn', async () => {
    let drop = () => {}
    const safe = new Promise<void>((r) => {
      drop = r
    })
    let calls = 0
    const x = prepare(
      {
        async responde() {
          calls++
          await safe
          return { texto: 'feito', chamadas: [], uso: { entrada: 1, saida: 1 } }
        },
      },
      { automaticasPorWorkspace: 2 },
    )
    const ids = ['Rui', 'Gil', 'Ivo'].map((name) => {
      const a = x.db.createAgent(x.w.id, {
        nome: name,
        funcao: 'Dev',
        cor: 'turquoise',
        instrucoes: '',
        provedor: 'demo',
        modelo: 'demo',
        responsavelId: x.p.id,
      })
      const e = x.db.createRun({
        workspaceId: x.w.id,
        agenteId: a.id,
        pedido: 'rotina',
        rotinaId: `r-${name}`,
      })
      x.motor.enqueue(e)
      return e.id
    })
    for (let i = 0; i < 50 && calls < 2; i++) await Bun.sleep(10)
    await Bun.sleep(50)
    expect(calls).toBe(2)
    const waiting = ids.map((id) => x.db.getRun(id)).filter((e) => e?.estado === 'queued')
    expect(waiting).toHaveLength(1)
    expect(waiting[0]?.erro ?? '').toContain('outros trabalhos automáticos')
    drop()
  })

  test('credit exhausted on the CLI: fails right away, short message with the code, no JSON in the chat', async () => {
    const rawText = '{"duration_api_ms":0,"session_id":"s1","result":"Credit balance is too low","usage":{}}'
    const x = prepare({
      async responde() {
        throw classifyCliOutput('Claude Code', 1, rawText, '')
      },
    })
    const e = x.pede('oi')
    await x.motor.idle()
    const exec = x.db.getRun(e.id)
    expect(exec?.estado).toBe('failed')
    expect(exec?.tentativas ?? 0).toBe(0)
    expect(exec?.erro).not.toMatch(/duration_api_ms|session_id|"usage"/)
    const msg = x.db.messages(x.conversa.id).at(-1)
    const error = msg?.partes?.find((p) => p.tipo === 'error')
    expect(error).toMatchObject({ tipo: 'error', codigo: 'credito_esgotado' })
    expect(JSON.stringify(msg)).not.toMatch(/duration_api_ms|session_id/)
  })

  test('a context that does not empty: fails right away, without retrying with the same context', async () => {
    const rawText = JSON.stringify({
      is_error: true,
      api_error: 'autocompact_thrashing',
      terminal_reason: 'rapid_refill_breaker',
      result:
        'Autocompact is thrashing: the context refilled to the limit within 3 turns of the previous compact, 3 times in a row.',
    })
    let n = 0
    const x = prepare({
      async responde() {
        n++
        throw classifyCliOutput('Claude Code', 1, rawText, '')
      },
    })
    const e = x.pede('oi')
    await x.motor.idle()
    const exec = x.db.getRun(e.id)
    expect(n).toBe(1)
    expect(exec?.estado).toBe('failed')
    expect(exec?.tentativas ?? 0).toBe(0)
    const error = x.db
      .messages(x.conversa.id)
      .at(-1)
      ?.partes?.find((p) => p.tipo === 'error')
    expect(error).toMatchObject({ tipo: 'error', codigo: 'contexto_estourado' })
  })

  test("a CLI failure goes to the owner's error report, without a secret, and never to the chat", async () => {
    const registered: { ws: string; tipo: string; mensagem: string; onde: string }[] = []
    const x = prepare(
      {
        async responde() {
          throw classifyCliOutput('Claude Code', 1, '', 'error: unknown option --effort token=abc123456789')
        },
      },
      { registraErro: (ws, e, where) => registered.push({ ws, ...e, onde: where }) },
    )
    const e = x.pede('oi')
    await x.motor.idle()
    // uma falha sem motivo tenta de novo uma vez (ADR 0135); a segunda falha fica
    expect(x.db.getRun(e.id)?.estado).toBe('queued')
    expect(x.db.getRun(e.id)?.tentativas).toBe(1)
    x.db.updateRun(e.id, { tentarEm: Date.now() - 1 })
    x.motor.enqueue()
    await x.motor.idle()
    expect(x.db.getRun(e.id)?.estado).toBe('failed')
    expect(registered).toHaveLength(2)
    expect(registered[0]).toMatchObject({
      ws: x.w.id,
      tipo: 'provedor.falha_do_provedor',
      onde: 'Claude Code de Teo',
    })
    expect(registered[0]?.mensagem).toContain('unknown option --effort')
    expect(registered[0]?.mensagem).not.toContain('abc123456789')
    expect(JSON.stringify(x.db.messages(x.conversa.id))).not.toContain('unknown option')
  })

  test('account limit: waits in the queue until the return time and resumes on its own, with the time in the time zone', async () => {
    let n = 0
    // o limite volta numa hora conhecida, daqui a duas horas
    const rollback = Date.now() + 2 * 3_600_000
    const x = prepare({
      async responde() {
        n++
        if (n === 1) throw new AccountError('limite_esgotado', 'Claude Code', 'usage limit', rollback)
        return { texto: 'Voltei.', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    })
    const e = x.pede('oi')
    await x.motor.idle()
    const wait = x.db.getRun(e.id)
    expect(wait?.estado).toBe('queued')
    expect(wait?.tentarEm).toBeGreaterThanOrEqual(rollback)
    const notice = x.db.messages(x.conversa.id).at(-1)
    expect(notice?.autorTipo).toBe('agent')
    expect(notice?.texto).toContain('Retomo sozinho')
    expect(notice?.texto).toContain(timezoneHour(rollback + 60_000, x.w.ajustes.fuso))
    const sleep = x.db.agent(x.agente.id)
    expect(sleep?.estado).toBe('sleeping')
    expect(sleep?.atividade).toContain(timezoneHour(rollback + 60_000, x.w.ajustes.fuso))
    x.db.updateRun(e.id, { tentarEm: Date.now() - 1 })
    x.motor.enqueue()
    await x.motor.idle()
    expect(x.db.getRun(e.id)?.estado).toBe('ready')
    expect(x.db.messages(x.conversa.id).at(-1)?.texto).toBe('Voltei.')
  })

  test('limit with no known time: tries again in half an hour, at most three times', async () => {
    const x = prepare({
      async responde() {
        throw new AccountError('limite_esgotado', 'Claude Code', 'usage limit')
      },
    })
    const e = x.pede('oi')
    for (let i = 0; i < 3; i++) {
      await x.motor.idle()
      const ex = x.db.getRun(e.id)
      expect(ex?.estado).toBe('queued')
      expect(ex?.tentarEm ?? 0).toBeGreaterThan(Date.now() + 29 * 60_000)
      x.db.updateRun(e.id, { tentarEm: Date.now() - 1 })
      x.motor.enqueue()
    }
    await x.motor.idle()
    expect(x.db.getRun(e.id)?.estado).toBe('failed')
    // o aviso de que retoma sai uma vez só, não a cada tentativa
    const notices = x.db.messages(x.conversa.id).filter((m) => m.texto.includes('Retomo sozinho'))
    expect(notices).toHaveLength(1)
  })

  test('an account never connected: fails right away with the code sem_conta', async () => {
    const x = prepare({
      async responde() {
        throw new AccountError('sem_conta', 'Anthropic', 'sem ANTHROPIC_API_KEY')
      },
    })
    const e = x.pede('oi')
    await x.motor.idle()
    expect(x.db.getRun(e.id)?.estado).toBe('failed')
    const msg = x.db.messages(x.conversa.id).at(-1)
    expect(msg?.partes?.find((p) => p.tipo === 'error')).toMatchObject({ tipo: 'error', codigo: 'sem_conta' })
  })

  test('restart before a read-only tool: runs again, without pretending the person refused', async () => {
    let n = 0
    const x = prepare({
      async responde(p) {
        n++
        if (n === 1)
          return {
            texto: '',
            chamadas: [{ id: 'c1', nome: 'listar_arquivos', argumentos: {} }],
            uso: { entrada: 0, saida: 0 },
          }
        const last = p.turnos.at(-1)
        return {
          texto: last?.papel === 'ferramenta' ? (last.resultados[0]?.conteudo ?? '') : '?',
          chamadas: [],
          uso: { entrada: 0, saida: 0 },
        }
      },
    })
    const e = x.db.createRun({
      workspaceId: x.w.id,
      agenteId: x.agente.id,
      conversaId: x.conversa.id,
      pedido: 'x',
    })
    // como se tivesse caído depois de o modelo pedir a ferramenta e antes do resultado
    x.db.updateRun(e.id, {
      estado: 'running',
      passos: [{ texto: 'Listar arquivos', estado: 'rodando', em: Date.now() }],
      historico: [
        { papel: 'usuario', texto: 'Pedido: x' },
        { papel: 'assistente', texto: '', chamadas: [{ id: 'c1', nome: 'listar_arquivos', argumentos: {} }] },
      ],
    })
    n = 1
    x.db.recoverRuns()
    x.motor.enqueue()
    await x.motor.idle()
    expect(x.db.getRun(e.id)?.estado).toBe('ready')
    expect(x.db.messages(x.conversa.id).at(-1)?.texto).not.toContain('reinício')
  })

  test('restart and effects: what was already done does not repeat; what fell in the middle stays uncertain', async () => {
    const create = (id: string, title: string) => ({
      id,
      nome: 'criar_tarefa',
      argumentos: { titulo: title },
    })
    let n = 0
    const x = prepare({
      async responde(p) {
        n++
        const last = p.turnos.at(-1)
        return {
          texto: last?.papel === 'ferramenta' ? last.resultados.map((r) => r.conteudo).join(' | ') : '?',
          chamadas: [],
          uso: { entrada: 0, saida: 0 },
        }
      },
    })
    x.db.updateAgent(x.agente.id, { acessos: { ...x.agente.acessos, tarefas: 'escrever' } })
    const e = x.db.createRun({
      workspaceId: x.w.id,
      agenteId: x.agente.id,
      conversaId: x.conversa.id,
      pedido: 'x',
    })
    // a 1ª chamada rodou e terminou; a 2ª começou e caiu no meio; a 3ª nem começou
    const done = x.db.startEffect({
      workspaceId: x.w.id,
      execucaoId: e.id,
      chamadaId: 'a',
      ferramenta: 'criar_tarefa',
      argumentos: {},
    })
    x.db.closeEffect(done.id, 'done', 'Tarefa #1 criada.')
    x.db.startEffect({
      workspaceId: x.w.id,
      execucaoId: e.id,
      chamadaId: 'b',
      ferramenta: 'criar_tarefa',
      argumentos: {},
    })
    x.db.updateRun(e.id, {
      estado: 'running',
      historico: [
        { papel: 'usuario', texto: 'Pedido: x' },
        { papel: 'assistente', texto: '', chamadas: [create('a', 'A'), create('b', 'B'), create('c', 'C')] },
      ],
    })
    x.db.recoverRuns()
    x.motor.enqueue()
    await x.motor.idle()
    expect(x.db.getRun(e.id)?.estado).toBe('ready')
    const response = x.db.messages(x.conversa.id).at(-1)?.texto ?? ''
    expect(response).toContain('Tarefa #1 criada.')
    expect(response).toContain('may have taken effect')
    // só a C rodou agora: A não se repetiu, B ficou para a pessoa conferir
    expect(x.db.tasks(x.w.id).map((t) => t.titulo)).toEqual(['C'])
    expect(n).toBe(1)
  })
})

describe('conversation memory', () => {
  test('long conversation: the old becomes a summary, the recent stays whole, and it can be searched', async () => {
    const x = prepare()
    for (let i = 1; i <= 45; i++)
      x.db.createMessage({
        conversaId: x.conversa.id,
        autorTipo: 'person',
        autorId: x.p.id,
        texto: i === 3 ? 'Ficou decidido: o prazo do Estúdio Norte é dia 20/12' : `mensagem ${i}`,
      })
    x.pede('oi')
    await x.motor.idle()
    await Bun.sleep(20)
    const r = x.db.conversationSummary(x.conversa.id, null)
    expect(r?.texto).toContain('Estúdio Norte')
    expect(r?.mensagens).toBeGreaterThan(20)
    const e = x.pede('e agora?')
    await x.motor.idle()
    const first = x.db.history<{ papel: string; texto: string }>(e.id)[0]
    expect(first?.texto).toContain('Summary of what came before')
    expect(first?.texto).toContain('mensagem 45')
    expect(first?.texto.split('Recent conversation')[1]).not.toContain('mensagem 2\n')
    expect(first?.texto).toContain('buscar_na_conversa')
    expect(x.db.conversationSearch(x.conversa.id, 'prazo estúdio')).toHaveLength(1)
  })
})

describe('approval card summary', () => {
  test('criar_agente data becomes readable fields, without [object Object]', () => {
    const r = summaryOf({
      id: '1',
      nome: 'criar_agente',
      argumentos: {
        dados: { nome: 'Rita', funcao: 'Suporte', acessos: { gestao: true }, ferramentas: ['a', 'b'] },
        motivo: 'pedido',
      },
    } as never)
    expect(r).not.toContain('[object Object]')
    expect(r).toContain('Rita')
    expect(r).toContain('Suporte')
    expect(r).toContain('Yes')
    expect(r).toContain('a, b')
  })
})

describe('local run brake', () => {
  function local() {
    let active = 0
    let peak = 0
    const ports: (() => void)[] = []
    const provider: Provider = {
      async responde() {
        active++
        peak = Math.max(peak, active)
        await new Promise<void>((ok) => ports.push(ok))
        active--
        return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    const t = prepare(provider, { paralelasLocais: 1 })
    t.db.updateAgent(t.agente.id, { provedor: 'ollama', modelo: 'llama3.2' })
    const wait = async (n: number) => {
      for (let i = 0; i < 200 && ports.length < n; i++) await Bun.sleep(5)
    }
    return { ...t, portas: ports, espera: wait, pico: () => peak }
  }

  test('the second waits for the slot and runs when the first finishes', async () => {
    const t = local()
    const a = t.pede('um')
    const b = t.pede('dois')
    await t.espera(1)
    await Bun.sleep(50)
    expect(t.portas).toHaveLength(1)
    expect(t.db.getRun(b.id)?.estado).not.toBe('ready')
    t.portas[0]?.()
    await t.espera(2)
    t.portas[1]?.()
    await t.motor.idle()
    expect(t.pico()).toBe(1)
    expect(t.db.getRun(a.id)?.estado).toBe('ready')
    expect(t.db.getRun(b.id)?.estado).toBe('ready')
  })

  test('stopping whoever waits does not block the others', async () => {
    const t = local()
    t.pede('um')
    const b = t.pede('dois')
    const c = t.pede('tres')
    await t.espera(1)
    await Bun.sleep(50)
    t.motor.target(b.id)
    t.portas[0]?.()
    await t.espera(2)
    t.portas[1]?.()
    await t.motor.idle()
    expect(t.db.getRun(b.id)?.estado).toBe('stopped')
    expect(t.db.getRun(c.id)?.estado).toBe('ready')
    expect(t.pico()).toBe(1)
  })
})

describe('hold to approve (#199)', () => {
  function pending(irreversible: boolean) {
    const { db, motor, p, w, agente, conversa } = prepare()
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'x',
    } as never)
    const app = db.createApproval({
      workspaceId: w.id,
      execucaoId: e.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      ferramenta: 'apagar_algo',
      argumentos: {},
      chamadaId: 'c1',
      titulo: 'Apagar',
      resumo: '',
      risco: 'high',
      motivo: '',
      liberavel: false,
      irreversivel: irreversible,
    })
    return { db, motor, p, ap: app }
  }

  test('irreversible: tap and a short hold are blocked; holding 1s approves and leaves a trace', () => {
    const { db, motor, p, ap } = pending(true)
    expect(() => motor.decide(ap.id, 'approved', p.id)).toThrow(DecisionError)
    expect(() => motor.decide(ap.id, 'approved', p.id, 'phone', { metodo: 'tap' })).toThrow(DecisionError)
    expect(() => motor.decide(ap.id, 'approved', p.id, 'phone', { metodo: 'hold', segurouMs: 999 })).toThrow(
      DecisionError,
    )
    expect(db.approval(ap.id)?.estado).toBe('pending')
    const done = motor.decide(ap.id, 'approved', p.id, 'phone', { metodo: 'hold', segurouMs: 1000 })
    expect(done?.estado).toBe('approved')
    expect(done?.decididaMetodo).toBe('hold')
    expect(done?.segurouMs).toBe(1000)
    const ev = db.events(done?.workspaceId ?? '').find((x) => x.tipo === 'aprovacao.aprovada')
    expect(ev?.dados).toMatchObject({
      metodo: 'hold',
      onde: 'phone',
      irreversivel: true,
      segurouMs: 1000,
    })
  })

  test('approval is idempotent and refusing does not require holding', () => {
    const { motor, p, ap } = pending(true)
    expect(motor.decide(ap.id, 'approved', p.id, 'inbox', { metodo: 'two_step' })?.estado).toBe('approved')
    expect(motor.decide(ap.id, 'approved', p.id, 'inbox', { metodo: 'two_step' })).toBeNull()
    const other = pending(true)
    expect(other.motor.decide(other.ap.id, 'declined', other.p.id)?.estado).toBe('declined')
  })

  test('reversible approves with a tap', () => {
    const { motor, p, ap } = pending(false)
    expect(motor.decide(ap.id, 'approved', p.id)?.estado).toBe('approved')
  })
})

describe('asTheComputer', () => {
  test("broto's Linux desktop and a person's computer are each described their own way", () => {
    expect(asTheComputer({ tipo: 'server', sistema: { so: 'linux 6.8' } as never })).toContain(
      'Linux desktop',
    )
    const mac = asTheComputer({ tipo: 'connected', sistema: { so: 'darwin 25.0.0' } as never })
    expect(mac).toContain('macOS')
    expect(mac).not.toContain('Linux')
  })

  test('a machine without a desktop does not promise a screen, and says the browser works without a window', () => {
    const withoutScreen = asTheComputer({
      tipo: 'server',
      sistema: { so: 'darwin 25.0.0', tela: false, navegador: true } as never,
    })
    expect(withoutScreen).toContain('runs windowless')
    expect(withoutScreen).toContain('navegador_abrir')
    expect(withoutScreen).not.toContain('computador de verdade')
    const nothing = asTheComputer({
      tipo: 'server',
      sistema: { so: 'linux 6.8', tela: false, navegador: false } as never,
    })
    expect(nothing).toContain('abrir_pagina')
    expect(nothing).not.toContain('tela de 1280')
  })
})
