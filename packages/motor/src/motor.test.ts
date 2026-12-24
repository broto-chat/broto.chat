import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Banco } from '@broto/db'
import { type Aviso, horaNoFuso } from '@broto/tipos'
import { descreve, proxima, valida } from '@broto/tipos/cron'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { classificaSaidaDeCli, ErroDeConta } from './erroDeConta'
import { ferramenta } from './ferramentas'
import { dentro } from './ferramentas/comum'
import type { Provedor } from './historico'
import { Motor } from './motor'
import { resumoDe } from './motor/comum'
import { comoEOComputador } from './motor/contexto'
import { ErroDecisao } from './motor/controle'
import { demo } from './provedores/demo'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

function prepara(provedor?: Provedor, extra: Partial<ConstructorParameters<typeof Motor>[0]> = {}) {
  const dataDir = pastaTemporaria('broto-')
  pastas.push(dataDir)
  const db = new Banco()
  const p = db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const avisos: Aviso[] = []
  const motor = new Motor({
    db,
    dataDir,
    avisa: (_w, a) => avisos.push(a),
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    ...(provedor ? { provedorDe: () => provedor } : {}),
    ...extra,
  })
  const agente = db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { comandos: 'escrever' },
    responsavelId: p.id,
  })
  const conversa = motor.direta(w.id, p.id, agente)
  const pede = (texto: string) => {
    db.criaMensagem({ conversaId: conversa.id, autorTipo: 'pessoa', autorId: p.id, texto })
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: texto,
    })
    motor.enfileira(e)
    return e
  }
  return { db, p, w, motor, agente, conversa, avisos, pede, dataDir }
}

describe('motor', () => {
  test('answers without tools', async () => {
    const { db, motor, conversa, pede } = prepara()
    const e = pede('oi')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('ready')
    const ms = db.mensagens(conversa.id)
    expect(ms.at(-1)?.autorTipo).toBe('agente')
  })

  test('escreve um arquivo e entrega', async () => {
    const { db, motor, conversa, pede, w } = prepara()
    pede('escreva um relatório da semana')
    await motor.ocioso()
    const ultima = db.mensagens(conversa.id).at(-1)
    expect(ultima?.partes.some((x) => x.tipo === 'entrega')).toBe(true)
    expect(ultima?.partes.some((x) => x.tipo === 'passos')).toBe(true)
    expect(db.entregas(w.id)).toHaveLength(1)
  })

  test('a command asks for approval and continues after ok', async () => {
    const { db, motor, conversa, pede, p, w, agente } = prepara()
    const e = pede('rode `echo ola-broto`')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('waiting')
    expect(db.agente(agente.id)?.estado).toBe('esperando')
    const [ap] = db.aprovacoes(w.id, 'pending')
    expect(ap?.ferramenta).toBe('rodar_comando')
    motor.decide(ap?.id ?? '', 'approved', p.id)
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('ready')
    expect(db.mensagens(conversa.id).at(-1)?.texto).toContain('ola-broto')
  })

  test('autonomy: the reason goes in the ok request; autonomous does not ask; denying blocks without asking', async () => {
    const { db, motor, pede, w, agente } = prepara()
    pede('rode `echo um`')
    await motor.ocioso()
    const [ap] = db.aprovacoes(w.id, 'pending')
    expect(ap?.motivo).toBe('Mode balanced of the workspace (risk alto)')
    expect(ap?.liberavel).toBe(true)

    const st = db.criaSetor(w.id, { nome: 'Produto', cor: 'bleu' })
    db.atualizaSetor(st.id, { autonomia: { modo: 'autonomo', regras: [], temporario: null } })
    db.atualizaAgente(agente.id, { setorId: st.id })
    const e2 = pede('rode `echo dois`')
    await motor.ocioso()
    expect(db.execucao(e2.id)?.estado).toBe('ready')
    expect(db.aprovacoes(w.id, 'pending')).toHaveLength(1)

    db.atualizaAgente(agente.id, {
      autonomia: { modo: null, regras: [{ alvo: 'cat:comandos', decisao: 'negar' }], temporario: null },
    })
    const e3 = pede('rode `echo tres`')
    await motor.ocioso()
    expect(db.execucao(e3.id)?.estado).toBe('ready')
    expect(db.aprovacoes(w.id, 'pending')).toHaveLength(1)
    expect(db.execucao(e3.id)?.passos.some((x) => x.texto.endsWith('(bloqueado)'))).toBe(true)
  })

  test('a refusal reaches the agent', async () => {
    const { db, motor, pede, p, w } = prepara()
    const e = pede('rode `rm -rf /`')
    await motor.ocioso()
    const [ap] = db.aprovacoes(w.id, 'pending')
    motor.decide(ap?.id ?? '', 'declined', p.id)
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('ready')
    expect(db.execucao(e.id)?.passos.some((x) => x.estado === 'falhou')).toBe(true)
  })

  test('a forgotten approval expires, with no person, and records where it was decided', async () => {
    const { db, motor, pede, p, w } = prepara()
    const ws = db.workspace(w.id)
    if (ws)
      db.atualizaWorkspace(w.id, {
        ajustes: { ...ws.ajustes, autonomia: { ...ws.ajustes.autonomia, expiraEm: 10 } },
      })
    const e = pede('rode `echo um`')
    await motor.ocioso()
    const [ap] = db.aprovacoes(w.id, 'pending')
    motor.verificaPrazos((ap?.criadoEm ?? 0) + 11 * 60_000)
    const exp = db.aprovacao(ap?.id ?? '')
    expect(exp?.estado).toBe('expired')
    expect(exp?.decididaPor).toBeNull()
    expect(exp?.expiradaEm).toBe((ap?.criadoEm ?? 0) + 11 * 60_000)
    expect(motor.decide(ap?.id ?? '', 'approved', p.id)).toBeNull()
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('ready')

    pede('rode `echo dois`')
    await motor.ocioso()
    const [ap2] = db.aprovacoes(w.id, 'pending')
    expect(motor.decide(ap2?.id ?? '', 'approved', p.id, 'phone')?.decididaOnde).toBe('phone')
  })

  test('the demo looks only at the request, not the previous conversation', async () => {
    const { db, motor, pede, w, p, conversa } = prepara()
    db.criaMensagem({ conversaId: conversa.id, autorTipo: 'pessoa', autorId: p.id, texto: 'rode `ls`' })
    pede('oi de novo')
    await motor.ocioso()
    expect(db.aprovacoes(w.id)).toHaveLength(0)
  })

  test('without command access, the tool does not even appear', async () => {
    const { db, motor, pede, agente, w } = prepara()
    db.atualizaAgente(agente.id, { acessos: { ...agente.acessos, comandos: 'nenhum' } })
    pede('rode `ls`')
    await motor.ocioso()
    expect(db.aprovacoes(w.id)).toHaveLength(0)
  })

  describe('conversation reductions (#561)', () => {
    const capta = () => {
      const vistas: string[][] = []
      const provedor: Provedor = {
        responde: async (p) => {
          vistas.push(p.ferramentas.map((f) => f.nome))
          return { texto: 'ok', chamadas: [], uso: { entrada: 0, saida: 0 } }
        },
      }
      return { vistas, provedor }
    }

    test('commands removed in this conversation: the run does not have the tool', async () => {
      const { vistas, provedor } = capta()
      const { db, motor, pede, agente, conversa, p } = prepara(provedor)
      pede('oi')
      await motor.ocioso()
      expect(vistas.at(-1)).toContain('rodar_comando')
      db.reduzConversa(conversa.id, agente.id, 'comandos', 'nenhum', p.id)
      pede('rode `ls`')
      await motor.ocioso()
      expect(vistas.at(-1)).not.toContain('rodar_comando')
    })

    test('without reading the reductions, nothing passes', async () => {
      const { vistas, provedor } = capta()
      const { db, motor, pede } = prepara(provedor)
      db.reducoesConversa = () => {
        throw new Error('banco fora')
      }
      pede('rode `ls`')
      await motor.ocioso()
      expect(vistas.at(-1)).not.toContain('rodar_comando')
    })
  })

  test('a provider error becomes an error message', async () => {
    const { db, motor, conversa, pede, agente } = prepara({
      responde: async () => {
        throw new Error('sem rede')
      },
    })
    const e = pede('oi')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('failed')
    expect(db.mensagens(conversa.id).at(-1)?.partes[0]).toEqual({ tipo: 'erro', texto: 'sem rede' })
    expect(db.agente(agente.id)?.estado).toBe('falhou')
  })

  test('an overdue routine fires and schedules the next', async () => {
    const { db, motor, agente, w } = prepara()
    const r = db.criaRotina({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Resumo',
      quando: '0 8 * * *',
      instrucao: 'oi',
      proximaEm: 1,
    })
    motor.verificaRotinas(Date.now())
    await motor.ocioso()
    const depois = db.rotina(r.id)
    expect(depois?.ultimoEstado).toBe('ready')
    expect((depois?.proximaEm ?? 0) > Date.now()).toBe(true)
  })

  test('a one-off return turns off after running', async () => {
    const { db, motor, agente, w } = prepara()
    const r = db.criaRotina({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Volta',
      quando: 'once',
      instrucao: 'oi',
      proximaEm: 1,
    })
    motor.verificaRotinas(Date.now())
    await motor.ocioso()
    expect(db.rotina(r.id)?.ativa).toBe(false)
  })
})

describe('ferramentas', () => {
  test("path does not leave the agent's folder", () => {
    expect(() => dentro('/tmp/a', '../b')).toThrow()
    expect(dentro('/tmp/a', 'x/y.md')).toBe('/tmp/a/x/y.md')
  })
})

describe('cron', () => {
  test('next daily trigger', () => {
    const base = Date.UTC(2026, 0, 1, 10, 0)
    expect(new Date(proxima('30 8 * * *', base, 'UTC')).toISOString()).toBe('2026-01-02T08:30:00.000Z')
  })
  test('respeita o fuso', () => {
    const base = Date.UTC(2026, 0, 1, 0, 0)
    expect(new Date(proxima('0 9 * * *', base, 'America/Sao_Paulo')).toISOString()).toBe(
      '2026-01-01T12:00:00.000Z',
    )
  })
  test('business days', () => {
    const sabado = Date.UTC(2026, 0, 3, 12, 0)
    expect(new Date(proxima('0 9 * * 1-5', sabado, 'UTC')).getUTCDay()).toBe(1)
  })
  test('valida e descreve', () => {
    expect(valida('0 9 * * 1-5')).toBeNull()
    expect(valida('99 * * * *')).not.toBeNull()
    expect(descreve('0 9 * * 1-5')).toBe('Monday to Friday at 09:00')
    expect(descreve('*/15 * * * *')).toBe('every 15 min')
    expect(descreve('0 14 * * 2,4')).toBe('Tuesdays and Thursdays, at 14:00')
    expect(descreve('5 4 1 2 *')).toBe('at a custom time')
  })

  test('memorizing stores and enters the system the next time', async () => {
    const { db, motor, agente, conversa, pede } = prepara()
    pede('lembre que o relatório sai toda sexta')
    await motor.ocioso()
    const ms = db.memorias(agente.id)
    expect(ms.map((m) => m.texto)).toEqual(['O relatório sai toda sexta'])
    const ultima = db.mensagens(conversa.id).at(-1)
    expect(ultima?.partes.some((p) => p.tipo === 'memoria')).toBe(true)
    let sistema = ''
    const espia: Provedor = {
      async responde(p) {
        sistema = p.sistema
        return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    const m2 = prepara(espia)
    m2.db.criaMemoria({
      workspaceId: m2.w.id,
      agenteId: m2.agente.id,
      texto: 'Prefere tabelas',
      origem: 'pessoa',
    })
    m2.pede('oi')
    await m2.motor.ocioso()
    expect(sistema).toContain('Prefere tabelas')
  })

  test('brain: the agent writes, searches and sees the index in the system', async () => {
    const { db, motor, conversa, pede, w } = prepara()
    pede('documente no cérebro que o deploy é às sextas')
    await motor.ocioso()
    const [pg] = db.paginas(w.id)
    expect(pg?.autorTipo).toBe('agente')
    expect(pg?.corpo).toContain('deploy')
    expect(
      db
        .mensagens(conversa.id)
        .at(-1)
        ?.partes.some((x) => x.tipo === 'pagina'),
    ).toBe(true)
    expect(pg?.tipo).toBe('licao')
    expect(pg?.estado).toBe('active')
    expect(pg?.corpo).toContain('## Cause')
    pede('o que diz o cérebro sobre deploy?')
    await motor.ocioso()
    expect(db.mensagens(conversa.id).at(-1)?.texto).toContain(pg?.slug ?? '?')
    let sistema = ''
    const espia: Provedor = {
      async responde(p) {
        sistema = p.sistema
        return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    const m2 = prepara(espia)
    m2.db.criaPagina({
      workspaceId: m2.w.id,
      slug: 'clientes',
      titulo: 'Clientes da casa',
      corpo: '',
      autorTipo: 'pessoa',
      autorId: m2.p.id,
    })
    m2.pede('oi')
    await m2.motor.ocioso()
    expect(sistema).toContain('Team brain (1 notes')
    expect(sistema).toContain('clientes')
    expect(sistema).not.toContain('Clientes da casa')
  })

  test('brain: review, section, department and what never enters', async () => {
    const { db, agente, w } = prepara()
    const ctx = {
      db,
      agente: db.agente(agente.id) as never,
      execucao: {} as never,
      pasta: '',
      avisa: () => {},
      partes: [],
      enfileira: () => {},
    }
    const roda = (nome: string, a: Record<string, unknown>) =>
      (ferramenta(nome) as NonNullable<ReturnType<typeof ferramenta>>).executa(ctx, a)
    // regra pede revisão: nasce sugerida
    const r1 = await roda('escrever_nota', {
      tipo: 'regra',
      titulo: 'Desconto máximo',
      resumo: 'Ninguém dá mais de 10% sem o financeiro',
      corpo: '## Regra\n\nNo máximo 10%.',
    })
    expect(String(r1)).toContain('reviews')
    const sug = db.paginaPorSlug(w.id, 'desconto-maximo')
    expect(sug?.estado).toBe('suggested')
    expect(sug?.corpo).toContain('## Why it exists')
    // segredo não entra
    await expect(
      roda('escrever_nota', {
        tipo: 'licao',
        titulo: 'Chave',
        resumo: 'x',
        corpo: 'a senha: hunter2abc',
      }),
    ).rejects.toThrow('password')
    // empresa não escreve: só pessoas
    await expect(
      roda('escrever_nota', { tipo: 'empresa', titulo: 'A', resumo: 'b', corpo: '' }),
    ).rejects.toThrow('only people')
    // lê só a seção pedida
    db.criaPagina({
      workspaceId: w.id,
      slug: 'deploy',
      titulo: 'Deploy',
      tipo: 'processo',
      resumo: 'Como subir',
      corpo: '## Quando usar\n\nSempre.\n\n## Passo a passo\n\n1. Rodar testes\n2. Subir',
      autorTipo: 'pessoa',
      autorId: null,
    })
    const sec = String(await roda('ler_nota', { nota: 'deploy', secao: 'passo' }))
    expect(sec).toContain('Rodar testes')
    expect(sec).not.toContain('Sempre.')
    // nota de outro setor não aparece para o agente
    const s = db.criaSetor(w.id, { nome: 'Vendas', cor: 'ouro' })
    const outra = db.paginaPorSlug(w.id, 'deploy')
    db.atualizaPagina(outra?.id ?? '', { setorId: s.id, editorTipo: 'pessoa', editorId: null })
    expect(String(await roda('buscar_cerebro', { consulta: 'deploy' }))).toContain('Nothing in the brain')
  })

  test('team rules enter whole even without the brain, and the agent only proposes changes to them', async () => {
    let sistema = ''
    const espia: Provedor = {
      async responde(p) {
        sistema = p.sistema
        return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    const { db, agente, w, p, pede, motor } = prepara(espia)
    db.atualizaAgente(agente.id, { acessos: { ...agente.acessos, wiki: 'nenhum' } })
    const regra = db.criaPagina({
      workspaceId: w.id,
      slug: 'commits',
      titulo: 'Commits',
      corpo: 'Commit sem citar IA e no formato tipo(escopo).',
      sempre: true,
      autorTipo: 'pessoa',
      autorId: p.id,
    })
    pede('oi')
    await motor.ocioso()
    expect(sistema).toContain('Team rules')
    expect(sistema).toContain('Commit sem citar IA e no formato tipo(escopo).')
    expect(sistema).not.toContain('Cérebro do time')
    db.atualizaAgente(agente.id, { acessos: { ...agente.acessos, wiki: 'escrever' } })
    const ctx = {
      db,
      agente: db.agente(agente.id) as never,
      execucao: {} as never,
      pasta: '',
      avisa: () => {},
      partes: [],
      enfileira: () => {},
    }
    const r = await (ferramenta('escrever_nota') as NonNullable<ReturnType<typeof ferramenta>>).executa(ctx, {
      tipo: 'licao',
      titulo: 'Commits',
      resumo: 'Pode citar IA',
      corpo: 'Pode citar IA.',
      nota: 'commits',
    })
    expect(String(r)).toContain('reviews')
    const depois = db.pagina(regra.id)
    expect(depois?.corpo).toBe('Commit sem citar IA e no formato tipo(escopo).')
    expect(depois?.proposta?.corpo).toContain('Pode citar IA.')
  })

  test('a stuck provider times out and the fallback brain answers', async () => {
    let sinalVisto: AbortSignal | undefined
    const travado: Provedor = {
      responde: (p) =>
        new Promise((_, no) => {
          sinalVisto = p.sinal
          p.sinal?.addEventListener('abort', () => no(new Error('abortado')))
        }),
    }
    const { db, motor, agente, conversa, pede } = prepara(undefined, {
      tempoProvedorMs: 40,
      provedorDe: (a) => (a.provedor === 'anthropic' ? travado : demo()),
    })
    db.atualizaAgente(agente.id, {
      provedor: 'anthropic',
      modelo: 'claude-sonnet-5-5',
      reserva: { provedor: 'demo', modelo: 'demo' },
    })
    pede('oi')
    await motor.ocioso()
    expect(sinalVisto?.aborted).toBe(true)
    const ultima = db.mensagens(conversa.id).at(-1)
    expect(ultima?.partes.some((p) => p.tipo === 'erro')).toBe(false)
    expect(JSON.stringify(ultima?.partes.find((p) => p.tipo === 'passos'))).toContain('reserva')
  })

  describe('retry on provider error', () => {
    const roda = async (erros: string[], opcoes: { reserva?: boolean } = {}) => {
      let chamadas = 0
      const esperas: number[] = []
      const flaky: Provedor = {
        async responde(p) {
          chamadas++
          const msg = erros[chamadas - 1]
          if (msg) throw new Error(msg)
          return demo().responde(p)
        },
      }
      const { db, motor, agente, conversa, pede } = prepara(undefined, {
        provedorDe: () => flaky,
        repeticao: { repeticoes: 2, recuoMs: 100, recuoMaxMs: 1000 },
        dorme: async (ms) => {
          esperas.push(ms)
        },
      })
      if (opcoes.reserva) db.atualizaAgente(agente.id, { reserva: { provedor: 'demo', modelo: 'demo' } })
      pede('oi')
      await motor.ocioso()
      const ultima = db.mensagens(conversa.id).at(-1)
      const passos = JSON.stringify(ultima?.partes.find((p) => p.tipo === 'passos') ?? '')
      return { chamadas, esperas, ultima, passos }
    }

    test('429 and 503 retry with backoff and the run finishes', async () => {
      const r = await roda(['429 rate limit', '503 unavailable'])
      expect(r.chamadas).toBe(3)
      expect(r.esperas.length).toBe(2)
      expect(r.esperas[1] ?? 0).toBeGreaterThan(r.esperas[0] ?? 0)
      expect(r.ultima?.partes.some((p) => p.tipo === 'erro')).toBe(false)
      expect(r.passos).toContain('tentativa 1 de 2')
      expect(r.passos).toContain('tentativa 2 de 2')
      expect(r.passos).toContain('429')
    })

    test('erro de rede repete', async () => {
      const r = await roda(['fetch failed'])
      expect(r.chamadas).toBe(2)
    })

    test('401 and 400 do not retry', async () => {
      for (const msg of ['401 unauthorized', '400 bad request']) {
        const r = await roda([msg, msg, msg])
        expect(r.chamadas).toBe(1)
        expect(r.esperas.length).toBe(0)
      }
    })

    test('past the attempt cap: fails after 3 calls', async () => {
      const r = await roda(['503', '503', '503', '503'])
      expect(r.chamadas).toBe(3)
      expect(r.esperas.length).toBe(2)
    })

    test('retries on the same provider before going to the fallback', async () => {
      const r = await roda(['503', '503', '503'], { reserva: true })
      expect(r.chamadas).toBeGreaterThanOrEqual(3)
      expect(r.passos).toContain('tentativa 2 de 2')
    })
  })

  describe('reserva de modeloReserva e conta', () => {
    test('stores the fallback account, provider and model on the run', async () => {
      const { db, motor, agente, pede } = prepara()
      db.atualizaAgente(agente.id, {
        provedor: 'anthropic',
        modelo: 'claude-sonnet-5-5',
        modeloReserva: [{ provedor: 'demo', modelo: 'demo-reserva', contaId: 'conta-1' }],
      })
      const e = pede('oi')
      await motor.ocioso()
      const x = db.execucao(e.id)
      expect(x?.contaId).toBe('conta-1')
      expect(x?.provedor).toBe('demo')
      expect(x?.modelo).toBe('demo-reserva')
    })

    test('the never policy does not switch', async () => {
      const { db, motor, agente, conversa, pede } = prepara()
      db.atualizaAgente(agente.id, {
        provedor: 'anthropic',
        modelo: 'claude-sonnet-5-5',
        modeloReserva: [{ provedor: 'demo', modelo: 'demo', contaId: 'conta-1' }],
        politicaTroca: 'nunca',
      })
      const e = pede('oi')
      await motor.ocioso()
      expect(db.execucao(e.id)?.contaId).toBeNull()
      expect(
        db
          .mensagens(conversa.id)
          .at(-1)
          ?.partes.some((p) => p.tipo === 'erro'),
      ).toBe(true)
    })

    test('somente local pula reserva de nuvem e nunca grava a conta dela', async () => {
      const { db, motor, agente, pede } = prepara()
      db.atualizaAgente(agente.id, {
        provedor: 'ollama',
        modelo: 'llama3',
        somenteLocal: true,
        modeloReserva: [{ provedor: 'anthropic', modelo: 'claude-sonnet-5-5', contaId: 'nuvem-1' }],
      })
      const e = pede('oi')
      await motor.ocioso()
      const x = db.execucao(e.id)
      expect(x?.contaId).toBeNull()
      expect(x?.provedor).not.toBe('anthropic')
    })
  })

  test('fallback brain steps in when the main one fails', async () => {
    const quebrado: Provedor = {
      async responde() {
        throw new Error('fora do ar')
      },
    }
    const { db, motor, agente, conversa, pede } = prepara()
    // o principal é anthropic sem chave: falha ao montar; a reserva é a demonstração
    db.atualizaAgente(agente.id, {
      provedor: 'anthropic',
      modelo: 'claude-sonnet-5-5',
      reserva: { provedor: 'demo', modelo: 'demo' },
    })
    pede('oi')
    await motor.ocioso()
    const ultima = db.mensagens(conversa.id).at(-1)
    expect(ultima?.autorTipo).toBe('agente')
    expect(ultima?.partes.some((p) => p.tipo === 'erro')).toBe(false)
    const passos = ultima?.partes.find((p) => p.tipo === 'passos')
    expect(JSON.stringify(passos)).toContain('reserva')
    // sem reserva, a falha vira erro na conversa
    const m2 = prepara(quebrado)
    m2.pede('oi')
    await m2.motor.ocioso()
    expect(
      m2.db
        .mensagens(m2.conversa.id)
        .at(-1)
        ?.partes.some((p) => p.tipo === 'erro'),
    ).toBe(true)
  })

  test('a local agent never falls back to the cloud: zero calls, on both paths', async () => {
    for (const [caminho, somenteLocal] of [
      ['montar', false],
      ['executar', false],
      ['montar', true],
      ['executar', true],
    ] as const) {
      let chamadasNuvem = 0
      let provedoresNuvem = 0
      const nuvem: Provedor = {
        async responde() {
          chamadasNuvem++
          return { texto: 'nuvem', chamadas: [], uso: { entrada: 1, saida: 1 } }
        },
      }
      const { db, motor, agente, conversa, pede } = prepara(undefined, {
        provedorDe: (a) => {
          if (a.provedor === 'anthropic') {
            provedoresNuvem++
            return nuvem
          }
          if (caminho === 'montar') throw new Error('runtime local fora do ar')
          return {
            async responde() {
              throw new Error('runtime local caiu')
            },
          }
        },
      })
      db.atualizaAgente(agente.id, {
        provedor: 'ollama',
        modelo: 'llama3.2',
        somenteLocal,
        reserva: { provedor: 'anthropic', modelo: 'claude-sonnet-5-5' },
      })
      const exec = pede('oi')
      await motor.ocioso()
      expect(chamadasNuvem).toBe(0)
      expect(provedoresNuvem).toBe(0)
      const ultima = db.mensagens(conversa.id).at(-1)
      expect(ultima?.partes.some((p) => p.tipo === 'erro')).toBe(true)
      expect(JSON.stringify(db.execucao(exec.id)?.passos)).toContain('Bloqueei a troca para a nuvem')
    }
  })

  test('the main agent gets the team news in the turn, not in the system', async () => {
    // a execução da Seiva também roda; guarda todos os pedidos e olha o do agente principal
    const sistemas: string[] = []
    const turnos: string[] = []
    const espia: Provedor = {
      async responde(p) {
        sistemas.push(p.sistema)
        const t = p.turnos[0]
        if (t?.papel === 'usuario') turnos.push(t.texto)
        return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    const { db, w, motor, agente, pede, p } = prepara(espia)
    const seiva = db.criaAgente(w.id, {
      nome: 'Seiva',
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: p.id,
    })
    db.atualizaWorkspace(w.id, { ajustes: { principalId: agente.id } })
    db.criaExecucao({ workspaceId: w.id, agenteId: seiva.id, pedido: 'x', titulo: 'Fechar custos' })
    pede('o que há de novo?')
    await motor.ocioso()
    const sistema = sistemas.find((x) => x.includes('agente principal')) ?? ''
    // o sistema fica estável entre execuções (cabe no cache): nada de hora nem novidades nele
    expect(sistema).not.toContain('Fechar custos')
    expect(sistema).not.toMatch(/\d{2}:\d{2}/)
    const turno = turnos.find((x) => x.includes('o que há de novo')) ?? ''
    expect(turno).toContain('Seiva: Fechar custos')
    expect(turno).toContain('Now:')
  })
})

describe('communication between agents', () => {
  const comSeiva = (x: ReturnType<typeof prepara>) =>
    x.db.criaAgente(x.w.id, {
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
    const x = prepara()
    const seiva = comSeiva(x)
    const e = x.pede('peça à Seiva para rode `echo da-seiva`')
    await x.motor.ocioso()
    // Seiva precisa de ok para o comando: a delegação fica esperando informação
    const [d] = x.db.delegacoesDaOrigem(e.id)
    expect(d?.paraAgenteId).toBe(seiva.id)
    expect(d?.estado).toBe('needs_info')
    expect(x.db.execucao(e.id)?.estado).toBe('waiting')
    const [ap] = x.db.aprovacoes(x.w.id, 'pending')
    x.motor.decide(ap?.id ?? '', 'approved', x.p.id)
    await x.motor.ocioso()
    expect(x.db.delegacao(d?.id ?? '')?.estado).toBe('completed')
    expect(x.db.delegacao(d?.id ?? '')?.resultado).toContain('da-seiva')
    expect(x.db.execucao(e.id)?.estado).toBe('ready')
    const ultima = x.db.mensagens(x.conversa.id).at(-1)
    expect(ultima?.autorId).toBe(x.agente.id)
    expect(ultima?.texto).toContain('Reply from Seiva')
  })

  test('a cycle and a nonexistent agent come back as an error, without stalling', async () => {
    const x = prepara()
    comSeiva(x)
    const e = x.pede('peça ao Zeca para olhar o deploy')
    await x.motor.ocioso()
    expect(x.db.execucao(e.id)?.estado).toBe('ready')
    expect(x.db.mensagens(x.conversa.id).at(-1)?.texto).toContain('there is no agent named Zeca')
    // Seiva, a pedido de Teo, tenta pedir de volta ao Teo
    const e2 = x.pede('peça à Seiva para pedir ao Teo que veja os testes')
    await x.motor.ocioso()
    const [d] = x.db.delegacoesDaOrigem(e2.id)
    expect(d?.estado).toBe('completed')
    expect(d?.resultado).toContain('is already waiting for you')
    expect(x.db.execucao(e2.id)?.estado).toBe('ready')
  })

  test('deadline passed: whoever asked keeps knowing no answer came', async () => {
    const x = prepara()
    comSeiva(x)
    const e = x.pede('peça à Seiva para rode `echo demora`')
    await x.motor.ocioso()
    const [d] = x.db.delegacoesDaOrigem(e.id)
    x.motor.verificaPrazos((d?.prazoEm ?? 0) + 1)
    await x.motor.ocioso()
    expect(x.db.delegacao(d?.id ?? '')?.estado).toBe('expired')
    expect(x.db.execucao(d?.execucaoId ?? '')?.estado).toBe('stopped')
    expect(x.db.execucao(e.id)?.estado).toBe('ready')
    expect(x.db.mensagens(x.conversa.id).at(-1)?.texto).toContain('did not reply in time')
  })

  test('stopping whoever asked cancels whoever was working for them', async () => {
    const x = prepara()
    comSeiva(x)
    const e = x.pede('peça à Seiva para rode `echo x`')
    await x.motor.ocioso()
    const [d] = x.db.delegacoesDaOrigem(e.id)
    x.motor.para(e.id)
    expect(x.db.delegacao(d?.id ?? '')?.estado).toBe('canceled')
    expect(x.db.execucao(d?.execucaoId ?? '')?.estado).toBe('stopped')
    expect(x.db.aprovacoes(x.w.id, 'pending')).toHaveLength(0)
  })
})

describe('resilience', () => {
  test('temporary error: waits and tries again, with no error message', async () => {
    let n = 0
    const instavel: Provedor = {
      async responde() {
        n++
        if (n === 1) throw new Error('429 rate limit')
        return { texto: 'Voltei.', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    // sem repetição na chamada: o erro vai para a fila da execução
    const x = prepara(instavel, { repeticao: { repeticoes: 0, recuoMs: 0, recuoMaxMs: 0 } })
    const e = x.pede('oi')
    await x.motor.ocioso()
    const espera = x.db.execucao(e.id)
    expect(espera?.estado).toBe('queued')
    expect(espera?.tentativas).toBe(1)
    expect(x.db.mensagens(x.conversa.id).at(-1)?.autorTipo).toBe('pessoa')
    x.db.atualizaExecucao(e.id, { tentarEm: Date.now() - 1 })
    x.motor.enfileira()
    await x.motor.ocioso()
    expect(x.db.execucao(e.id)?.estado).toBe('ready')
    expect(x.db.mensagens(x.conversa.id).at(-1)?.texto).toBe('Voltei.')
  })

  test('an error that does not pass: fails right away', async () => {
    const x = prepara({
      async responde() {
        throw new Error('chave inválida')
      },
    })
    const e = x.pede('oi')
    await x.motor.ocioso()
    expect(x.db.execucao(e.id)?.estado).toBe('failed')
  })

  test('automatic work has a per-workspace cap: the rest waits its turn', async () => {
    let soltar = () => {}
    const segura = new Promise<void>((r) => {
      soltar = r
    })
    let chamadas = 0
    const x = prepara(
      {
        async responde() {
          chamadas++
          await segura
          return { texto: 'feito', chamadas: [], uso: { entrada: 1, saida: 1 } }
        },
      },
      { automaticasPorWorkspace: 2 },
    )
    const ids = ['Rui', 'Gil', 'Ivo'].map((nome) => {
      const a = x.db.criaAgente(x.w.id, {
        nome,
        funcao: 'Dev',
        cor: 'turquoise',
        instrucoes: '',
        provedor: 'demo',
        modelo: 'demo',
        responsavelId: x.p.id,
      })
      const e = x.db.criaExecucao({
        workspaceId: x.w.id,
        agenteId: a.id,
        pedido: 'rotina',
        rotinaId: `r-${nome}`,
      })
      x.motor.enfileira(e)
      return e.id
    })
    for (let i = 0; i < 50 && chamadas < 2; i++) await Bun.sleep(10)
    await Bun.sleep(50)
    expect(chamadas).toBe(2)
    const esperando = ids.map((id) => x.db.execucao(id)).filter((e) => e?.estado === 'queued')
    expect(esperando).toHaveLength(1)
    expect(esperando[0]?.erro ?? '').toContain('outros trabalhos automáticos')
    soltar()
  })

  test('credit exhausted on the CLI: fails right away, short message with the code, no JSON in the chat', async () => {
    const cru = '{"duration_api_ms":0,"session_id":"s1","result":"Credit balance is too low","usage":{}}'
    const x = prepara({
      async responde() {
        throw classificaSaidaDeCli('Claude Code', 1, cru, '')
      },
    })
    const e = x.pede('oi')
    await x.motor.ocioso()
    const exec = x.db.execucao(e.id)
    expect(exec?.estado).toBe('failed')
    expect(exec?.tentativas ?? 0).toBe(0)
    expect(exec?.erro).not.toMatch(/duration_api_ms|session_id|usage/)
    const msg = x.db.mensagens(x.conversa.id).at(-1)
    const erro = msg?.partes?.find((p) => p.tipo === 'erro')
    expect(erro).toMatchObject({ tipo: 'erro', codigo: 'credito_esgotado' })
    expect(JSON.stringify(msg)).not.toMatch(/duration_api_ms|session_id/)
  })

  test('a context that does not empty: fails right away, without retrying with the same context', async () => {
    const cru = JSON.stringify({
      is_error: true,
      api_error: 'autocompact_thrashing',
      terminal_reason: 'rapid_refill_breaker',
      result:
        'Autocompact is thrashing: the context refilled to the limit within 3 turns of the previous compact, 3 times in a row.',
    })
    let n = 0
    const x = prepara({
      async responde() {
        n++
        throw classificaSaidaDeCli('Claude Code', 1, cru, '')
      },
    })
    const e = x.pede('oi')
    await x.motor.ocioso()
    const exec = x.db.execucao(e.id)
    expect(n).toBe(1)
    expect(exec?.estado).toBe('failed')
    expect(exec?.tentativas ?? 0).toBe(0)
    const erro = x.db
      .mensagens(x.conversa.id)
      .at(-1)
      ?.partes?.find((p) => p.tipo === 'erro')
    expect(erro).toMatchObject({ tipo: 'erro', codigo: 'contexto_estourado' })
  })

  test("a CLI failure goes to the owner's error report, without a secret, and never to the chat", async () => {
    const registrados: { ws: string; tipo: string; mensagem: string; onde: string }[] = []
    const x = prepara(
      {
        async responde() {
          throw classificaSaidaDeCli(
            'Claude Code',
            1,
            '',
            'error: unknown option --effort token=abc123456789',
          )
        },
      },
      { registraErro: (ws, e, onde) => registrados.push({ ws, ...e, onde }) },
    )
    const e = x.pede('oi')
    await x.motor.ocioso()
    // uma falha sem motivo tenta de novo uma vez (ADR 0135); a segunda falha fica
    expect(x.db.execucao(e.id)?.estado).toBe('queued')
    expect(x.db.execucao(e.id)?.tentativas).toBe(1)
    x.db.atualizaExecucao(e.id, { tentarEm: Date.now() - 1 })
    x.motor.enfileira()
    await x.motor.ocioso()
    expect(x.db.execucao(e.id)?.estado).toBe('failed')
    expect(registrados).toHaveLength(2)
    expect(registrados[0]).toMatchObject({
      ws: x.w.id,
      tipo: 'provedor.falha_do_provedor',
      onde: 'Claude Code de Teo',
    })
    expect(registrados[0]?.mensagem).toContain('unknown option --effort')
    expect(registrados[0]?.mensagem).not.toContain('abc123456789')
    expect(JSON.stringify(x.db.mensagens(x.conversa.id))).not.toContain('unknown option')
  })

  test('account limit: waits in the queue until the return time and resumes on its own, with the time in the time zone', async () => {
    let n = 0
    // o limite volta numa hora conhecida, daqui a duas horas
    const volta = Date.now() + 2 * 3_600_000
    const x = prepara({
      async responde() {
        n++
        if (n === 1) throw new ErroDeConta('limite_esgotado', 'Claude Code', 'usage limit', volta)
        return { texto: 'Voltei.', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    })
    const e = x.pede('oi')
    await x.motor.ocioso()
    const espera = x.db.execucao(e.id)
    expect(espera?.estado).toBe('queued')
    expect(espera?.tentarEm).toBeGreaterThanOrEqual(volta)
    const aviso = x.db.mensagens(x.conversa.id).at(-1)
    expect(aviso?.autorTipo).toBe('agente')
    expect(aviso?.texto).toContain('Retomo sozinho')
    expect(aviso?.texto).toContain(horaNoFuso(volta + 60_000, x.w.ajustes.fuso))
    const dorme = x.db.agente(x.agente.id)
    expect(dorme?.estado).toBe('dormindo')
    expect(dorme?.atividade).toContain(horaNoFuso(volta + 60_000, x.w.ajustes.fuso))
    x.db.atualizaExecucao(e.id, { tentarEm: Date.now() - 1 })
    x.motor.enfileira()
    await x.motor.ocioso()
    expect(x.db.execucao(e.id)?.estado).toBe('ready')
    expect(x.db.mensagens(x.conversa.id).at(-1)?.texto).toBe('Voltei.')
  })

  test('limit with no known time: tries again in half an hour, at most three times', async () => {
    const x = prepara({
      async responde() {
        throw new ErroDeConta('limite_esgotado', 'Claude Code', 'usage limit')
      },
    })
    const e = x.pede('oi')
    for (let i = 0; i < 3; i++) {
      await x.motor.ocioso()
      const ex = x.db.execucao(e.id)
      expect(ex?.estado).toBe('queued')
      expect(ex?.tentarEm ?? 0).toBeGreaterThan(Date.now() + 29 * 60_000)
      x.db.atualizaExecucao(e.id, { tentarEm: Date.now() - 1 })
      x.motor.enfileira()
    }
    await x.motor.ocioso()
    expect(x.db.execucao(e.id)?.estado).toBe('failed')
    // o aviso de que retoma sai uma vez só, não a cada tentativa
    const avisos = x.db.mensagens(x.conversa.id).filter((m) => m.texto.includes('Retomo sozinho'))
    expect(avisos).toHaveLength(1)
  })

  test('an account never connected: fails right away with the code sem_conta', async () => {
    const x = prepara({
      async responde() {
        throw new ErroDeConta('sem_conta', 'Anthropic', 'sem ANTHROPIC_API_KEY')
      },
    })
    const e = x.pede('oi')
    await x.motor.ocioso()
    expect(x.db.execucao(e.id)).toMatchObject({
      estado: 'failed',
      erroConta: { codigo: 'sem_conta', conta: 'Anthropic' },
    })
    const msg = x.db.mensagens(x.conversa.id).at(-1)
    expect(msg?.partes?.find((p) => p.tipo === 'erro')).toMatchObject({
      tipo: 'erro',
      codigo: 'sem_conta',
      conta: 'Anthropic',
    })
  })

  test('restart before a read-only tool: runs again, without pretending the person refused', async () => {
    let n = 0
    const x = prepara({
      async responde(p) {
        n++
        if (n === 1)
          return {
            texto: '',
            chamadas: [{ id: 'c1', nome: 'listar_arquivos', argumentos: {} }],
            uso: { entrada: 0, saida: 0 },
          }
        const ult = p.turnos.at(-1)
        return {
          texto: ult?.papel === 'ferramenta' ? (ult.resultados[0]?.conteudo ?? '') : '?',
          chamadas: [],
          uso: { entrada: 0, saida: 0 },
        }
      },
    })
    const e = x.db.criaExecucao({
      workspaceId: x.w.id,
      agenteId: x.agente.id,
      conversaId: x.conversa.id,
      pedido: 'x',
    })
    // como se tivesse caído depois de o modelo pedir a ferramenta e antes do resultado
    x.db.atualizaExecucao(e.id, {
      estado: 'running',
      passos: [{ texto: 'Listar arquivos', estado: 'rodando', em: Date.now() }],
      historico: [
        { papel: 'usuario', texto: 'Pedido: x' },
        { papel: 'assistente', texto: '', chamadas: [{ id: 'c1', nome: 'listar_arquivos', argumentos: {} }] },
      ],
    })
    n = 1
    x.db.recuperaExecucoes()
    x.motor.enfileira()
    await x.motor.ocioso()
    expect(x.db.execucao(e.id)?.estado).toBe('ready')
    expect(x.db.mensagens(x.conversa.id).at(-1)?.texto).not.toContain('reinício')
  })

  test('restart and effects: what was already done does not repeat; what fell in the middle stays uncertain', async () => {
    const criar = (id: string, titulo: string) => ({ id, nome: 'criar_tarefa', argumentos: { titulo } })
    let n = 0
    const x = prepara({
      async responde(p) {
        n++
        const ult = p.turnos.at(-1)
        return {
          texto: ult?.papel === 'ferramenta' ? ult.resultados.map((r) => r.conteudo).join(' | ') : '?',
          chamadas: [],
          uso: { entrada: 0, saida: 0 },
        }
      },
    })
    x.db.atualizaAgente(x.agente.id, { acessos: { ...x.agente.acessos, tarefas: 'escrever' } })
    const e = x.db.criaExecucao({
      workspaceId: x.w.id,
      agenteId: x.agente.id,
      conversaId: x.conversa.id,
      pedido: 'x',
    })
    // a 1ª chamada rodou e terminou; a 2ª começou e caiu no meio; a 3ª nem começou
    const feito = x.db.comecaEfeito({
      workspaceId: x.w.id,
      execucaoId: e.id,
      chamadaId: 'a',
      ferramenta: 'criar_tarefa',
      argumentos: {},
    })
    x.db.fechaEfeito(feito.id, 'done', 'Tarefa #1 criada.')
    x.db.comecaEfeito({
      workspaceId: x.w.id,
      execucaoId: e.id,
      chamadaId: 'b',
      ferramenta: 'criar_tarefa',
      argumentos: {},
    })
    x.db.atualizaExecucao(e.id, {
      estado: 'running',
      historico: [
        { papel: 'usuario', texto: 'Pedido: x' },
        { papel: 'assistente', texto: '', chamadas: [criar('a', 'A'), criar('b', 'B'), criar('c', 'C')] },
      ],
    })
    x.db.recuperaExecucoes()
    x.motor.enfileira()
    await x.motor.ocioso()
    expect(x.db.execucao(e.id)?.estado).toBe('ready')
    const resposta = x.db.mensagens(x.conversa.id).at(-1)?.texto ?? ''
    expect(resposta).toContain('Tarefa #1 criada.')
    expect(resposta).toContain('may have taken effect')
    // só a C rodou agora: A não se repetiu, B ficou para a pessoa conferir
    expect(x.db.tarefas(x.w.id).map((t) => t.titulo)).toEqual(['C'])
    expect(n).toBe(1)
  })
})

describe('conversation memory', () => {
  test('long conversation: the old becomes a summary, the recent stays whole, and it can be searched', async () => {
    const x = prepara()
    for (let i = 1; i <= 45; i++)
      x.db.criaMensagem({
        conversaId: x.conversa.id,
        autorTipo: 'pessoa',
        autorId: x.p.id,
        texto: i === 3 ? 'Ficou decidido: o prazo do Estúdio Norte é dia 20/12' : `mensagem ${i}`,
      })
    x.pede('oi')
    await x.motor.ocioso()
    await Bun.sleep(20)
    const r = x.db.resumoConversa(x.conversa.id, null)
    expect(r?.texto).toContain('Estúdio Norte')
    expect(r?.mensagens).toBeGreaterThan(20)
    const e = x.pede('e agora?')
    await x.motor.ocioso()
    const primeiro = x.db.historico<{ papel: string; texto: string }>(e.id)[0]
    expect(primeiro?.texto).toContain('Summary of what came before')
    expect(primeiro?.texto).toContain('mensagem 45')
    expect(primeiro?.texto.split('Recent conversation')[1]).not.toContain('mensagem 2\n')
    expect(primeiro?.texto).toContain('buscar_na_conversa')
    expect(x.db.buscaNaConversa(x.conversa.id, 'prazo estúdio')).toHaveLength(1)
  })
})

describe('approval card summary', () => {
  test('criar_agente data becomes readable fields, without [object Object]', () => {
    const r = resumoDe({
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
    let ativas = 0
    let pico = 0
    const portas: (() => void)[] = []
    const prov: Provedor = {
      async responde() {
        ativas++
        pico = Math.max(pico, ativas)
        await new Promise<void>((ok) => portas.push(ok))
        ativas--
        return { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
      },
    }
    const t = prepara(prov, { paralelasLocais: 1 })
    t.db.atualizaAgente(t.agente.id, { provedor: 'ollama', modelo: 'llama3.2' })
    const espera = async (n: number) => {
      for (let i = 0; i < 200 && portas.length < n; i++) await Bun.sleep(5)
    }
    return { ...t, portas, espera, pico: () => pico }
  }

  test('the second waits for the slot and runs when the first finishes', async () => {
    const t = local()
    const a = t.pede('um')
    const b = t.pede('dois')
    await t.espera(1)
    await Bun.sleep(50)
    expect(t.portas).toHaveLength(1)
    expect(t.db.execucao(b.id)?.estado).not.toBe('ready')
    t.portas[0]?.()
    await t.espera(2)
    t.portas[1]?.()
    await t.motor.ocioso()
    expect(t.pico()).toBe(1)
    expect(t.db.execucao(a.id)?.estado).toBe('ready')
    expect(t.db.execucao(b.id)?.estado).toBe('ready')
  })

  test('stopping whoever waits does not block the others', async () => {
    const t = local()
    t.pede('um')
    const b = t.pede('dois')
    const c = t.pede('tres')
    await t.espera(1)
    await Bun.sleep(50)
    t.motor.para(b.id)
    t.portas[0]?.()
    await t.espera(2)
    t.portas[1]?.()
    await t.motor.ocioso()
    expect(t.db.execucao(b.id)?.estado).toBe('stopped')
    expect(t.db.execucao(c.id)?.estado).toBe('ready')
    expect(t.pico()).toBe(1)
  })
})

describe('hold to approve (#199)', () => {
  function pendente(irreversivel: boolean) {
    const { db, motor, p, w, agente, conversa } = prepara()
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'x',
    } as never)
    const ap = db.criaAprovacao({
      workspaceId: w.id,
      execucaoId: e.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      ferramenta: 'apagar_algo',
      argumentos: {},
      chamadaId: 'c1',
      titulo: 'Apagar',
      resumo: '',
      risco: 'alto',
      motivo: '',
      liberavel: false,
      irreversivel,
    })
    return { db, motor, p, ap }
  }

  test('irreversible: tap and a short hold are blocked; holding 1s approves and leaves a trace', () => {
    const { db, motor, p, ap } = pendente(true)
    expect(() => motor.decide(ap.id, 'approved', p.id)).toThrow(ErroDecisao)
    expect(() => motor.decide(ap.id, 'approved', p.id, 'phone', { metodo: 'tap' })).toThrow(ErroDecisao)
    expect(() => motor.decide(ap.id, 'approved', p.id, 'phone', { metodo: 'hold', segurouMs: 999 })).toThrow(
      ErroDecisao,
    )
    expect(db.aprovacao(ap.id)?.estado).toBe('pending')
    const feita = motor.decide(ap.id, 'approved', p.id, 'phone', { metodo: 'hold', segurouMs: 1000 })
    expect(feita?.estado).toBe('approved')
    expect(feita?.decididaMetodo).toBe('hold')
    expect(feita?.segurouMs).toBe(1000)
    const ev = db.eventos(feita?.workspaceId ?? '').find((x) => x.tipo === 'aprovacao.aprovada')
    expect(ev?.dados).toMatchObject({
      metodo: 'hold',
      onde: 'phone',
      irreversivel: true,
      segurouMs: 1000,
    })
  })

  test('approval is idempotent and refusing does not require holding', () => {
    const { motor, p, ap } = pendente(true)
    expect(motor.decide(ap.id, 'approved', p.id, 'inbox', { metodo: 'two_step' })?.estado).toBe('approved')
    expect(motor.decide(ap.id, 'approved', p.id, 'inbox', { metodo: 'two_step' })).toBeNull()
    const outra = pendente(true)
    expect(outra.motor.decide(outra.ap.id, 'declined', outra.p.id)?.estado).toBe('declined')
  })

  test('reversible approves with a tap', () => {
    const { motor, p, ap } = pendente(false)
    expect(motor.decide(ap.id, 'approved', p.id)?.estado).toBe('approved')
  })
})

describe('comoEOComputador', () => {
  test("broto's Linux desktop and a person's computer are each described their own way", () => {
    expect(comoEOComputador({ tipo: 'server', sistema: { so: 'linux 6.8' } as never })).toContain(
      'Linux desktop',
    )
    const mac = comoEOComputador({ tipo: 'connected', sistema: { so: 'darwin 25.0.0' } as never })
    expect(mac).toContain('macOS')
    expect(mac).not.toContain('Linux')
  })

  test('a machine without a desktop does not promise a screen, and says the browser works without a window', () => {
    const semTela = comoEOComputador({
      tipo: 'server',
      sistema: { so: 'darwin 25.0.0', tela: false, navegador: true } as never,
    })
    expect(semTela).toContain('runs windowless')
    expect(semTela).toContain('navegador_abrir')
    expect(semTela).not.toContain('computador de verdade')
    const nada = comoEOComputador({
      tipo: 'server',
      sistema: { so: 'linux 6.8', tela: false, navegador: false } as never,
    })
    expect(nada).toContain('abrir_pagina')
    expect(nada).not.toContain('tela de 1280')
  })
})
