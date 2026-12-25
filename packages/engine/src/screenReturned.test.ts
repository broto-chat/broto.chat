import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import type { Agent, Id, Order } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import type { RunBridge } from './demandUnderBridge'
import { Engine } from './engine'
import type { EngineMachines } from './engine/base'
import type { Call, Provider, RequestRecord, ResponseRecord, Turn } from './history'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

type Script = (bridge?: RunBridge) => Promise<Call[]> | Call[]

let n = 0
const call = (name: string, args: Record<string, unknown> = {}): Call => ({
  id: `c${n++}`,
  nome: name,
  argumentos: args,
})
const read = () => call('navegador_ler')
const click = () => call('navegador_clicar', { alvo: 'Send' })

function prepare(brain: 'demo' | 'claude-code' = 'demo') {
  const dataDir = temporaryFolder('broto-screen-returned-')
  folders.push(dataDir)
  const db = new Db()
  const p = db.createPerson('ana@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Team', p.id)
  const machine = db.createMachine({ workspaceId: w.id, nome: 'This server', tipo: 'server' }, 'h')
  const seen: RequestRecord[] = []
  const script: Script[] = []
  const provider: Provider = {
    async responde(request: RequestRecord): Promise<ResponseRecord> {
      seen.push(structuredClone({ ...request, sinal: undefined, ponte: undefined }))
      const bridge = request.ponte ? engine.bridge(request.ponte.token) : null
      const calls = (await script.shift()?.(bridge ?? undefined)) ?? []
      return { texto: calls.length ? '' : 'done', chamadas: calls, uso: { entrada: 1, saida: 1 } }
    },
  }
  const screen = { takenBy: null as Id | null, page: 'Order draft', online: true }
  const orders: Order[] = []
  const central: EngineMachines = {
    enabled: () => screen.online,
    assumedBy: () => screen.takenBy,
    wait: async () => {
      screen.online = true
    },
    async request<T>(_m: Id, o: Order) {
      orders.push(o)
      if (o.tipo === 'pagina')
        return {
          feito: o.acao === 'ler' ? '' : 'Done.',
          pagina: { url: 'https://shop.test', titulo: 'Shop', texto: screen.page, links: [], campos: [] },
        } as T
      return { png: 'iVBORw0KGgo=', largura: 1280, altura: 800 } as T
    },
  }
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: (_a: Agent) => provider,
    maquinas: central,
    enderecoPonte: () => 'http://localhost:1',
    maquinaPadrao: () => machine.id,
    cofre: async () => 'S3cret-value',
  })
  const agent = (name: string) =>
    db.createAgent(w.id, {
      nome: name,
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: brain,
      modelo: 'demo',
      acessos: { conversas: 'escrever', computador: 'escrever', cofre: 'ler' },
      responsavelId: p.id,
    })
  const teo = agent('Teo')
  const other = agent('Max')
  db.createVaultItem(
    {
      workspaceId: w.id,
      tipo: 'login',
      nome: 'shop',
      site: 'https://shop.test',
      usuario: 'ana@b.c',
      descricao: '',
      agentes: [teo.id],
      criadoPor: p.id,
    },
    'encrypted',
  )
  const conversation = engine.direct(w.id, p.id, teo)
  const run = async (...steps: Script[]) => {
    script.push(...steps)
    db.createMessage({
      conversaId: conversation.id,
      autorTipo: 'person',
      autorId: p.id,
      texto: 'send the order',
    })
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: teo.id,
      conversaId: conversation.id,
      pedido: 'send the order',
      pessoaId: p.id,
    })
    engine.enqueue(e)
    await engine.idle()
    for (const a of db.approvals(w.id, 'pending')) engine.decide(a.id, 'approved', p.id)
    await engine.idle()
    return db.getRun(e.id) as NonNullable<ReturnType<Db['getRun']>>
  }
  const handBack = async (agentId: Id = teo.id) => {
    await Bun.sleep(5)
    screen.page = 'Cancel the subscription'
    db.registerScreenReturn({
      workspaceId: w.id,
      maquinaId: machine.id,
      agenteId: agentId,
      pessoaId: p.id,
      em: Date.now(),
    })
  }
  const done = (action: 'clicar' | 'preencher') =>
    orders.filter((o) => o.tipo === 'pagina' && o.acao === action).length
  const results = () =>
    (seen.at(-1)?.turnos ?? []).flatMap((t: Turn) => (t.papel === 'ferramenta' ? t.resultados : []))
  return { engine, run, handBack, other, screen, orders, done, results }
}

const NOTICE = /Ana used the screen until .*\d\d.*\. Look again before acting/

describe('screen handed back', () => {
  test('the click planned before does not happen, the next one after rereading does', async () => {
    const { run, handBack, done, results } = prepare()
    let clicksAfterBlock = -1
    let blockedImage: string | undefined
    const e = await run(
      () => [read()],
      async () => {
        await handBack()
        return [click()]
      },
      () => {
        clicksAfterBlock = done('clicar')
        blockedImage = results()[1]?.imagem
        return [click()]
      },
    )
    expect(clicksAfterBlock).toBe(0)
    expect(done('clicar')).toBe(1)
    const blocked = results()[1]
    expect(blocked?.conteudo).toMatch(NOTICE)
    expect(blocked?.conteudo).toContain('origem="page open in the browser"')
    expect(blocked?.conteudo).toContain('Cancel the subscription')
    expect(blockedImage).toBeDefined()
    expect(e.passos.filter((x) => /did not run|não rodou/.test(x.texto))).toMatchObject([
      { estado: 'falhou' },
    ])
  })

  test('nothing planned in the same response runs, even with a read in between', async () => {
    const { run, handBack, done, orders } = prepare()
    await run(
      () => [read()],
      async () => {
        await handBack()
        return [click(), read(), click(), call('tela_clicar', { x: 1, y: 1 })]
      },
    )
    expect(done('clicar')).toBe(0)
    expect(orders.filter((o) => o.tipo === 'mouse')).toHaveLength(0)
  })

  test.each([
    call('tela_clicar', { x: 1, y: 1 }),
    call('tela_digitar', { texto: 'hi' }),
    call('tela_tecla', { teclas: 'Return' }),
    call('tela_rolar', { direcao: 'baixo' }),
    call('navegador_preencher', { alvo: 'Name', texto: 'Ana', enviar: true }),
    call('cofre_digitar', { nome: 'shop', campo: 'senha', campo_da_pagina: 'Password' }),
  ])('$nome does not run on top of what was seen before', async (action) => {
    const { run, handBack, done, orders } = prepare()
    await run(
      () => [call('tela_ver')],
      async () => {
        await handBack()
        return [action]
      },
    )
    expect(orders.filter((o) => o.tipo === 'mouse' || o.tipo === 'teclado')).toHaveLength(0)
    expect(done('preencher')).toBe(0)
  })

  test('looking after the return lets the agent act', async () => {
    const { run, handBack, done } = prepare()
    await run(
      () => [read()],
      async () => {
        await handBack()
        return [read()]
      },
      () => [click()],
    )
    expect(done('clicar')).toBe(1)
  })

  test('a return between two runs blocks the first action of the next one', async () => {
    const { run, handBack, done, results } = prepare()
    await run(() => [read()])
    await handBack()
    let clicksAfterBlock = -1
    await run(
      () => [click()],
      () => {
        clicksAfterBlock = done('clicar')
        return [click()]
      },
    )
    expect(clicksAfterBlock).toBe(0)
    expect(done('clicar')).toBe(1)
    expect(results().some((r) => NOTICE.test(r.conteudo))).toBe(true)
  })

  test('what was seen in an earlier run still counts, and another agent does not block', async () => {
    const { run, handBack, other, done } = prepare()
    await run(() => [read()])
    await handBack(other.id)
    await run(() => [click()])
    expect(done('clicar')).toBe(1)
  })

  test('a machine that is down when checked still waits for a new look', async () => {
    const { run, handBack, screen, done, results } = prepare()
    await run(
      () => [read()],
      async () => {
        await handBack()
        screen.online = false
        return [click()]
      },
    )
    expect(done('clicar')).toBe(0)
    expect(results()[1]?.conteudo).toMatch(NOTICE)
  })

  test('nothing changes while the person still has the screen', async () => {
    const { run, handBack, screen, done, results } = prepare()
    await run(
      () => [read()],
      async () => {
        await handBack()
        screen.takenBy = 'ana'
        return [click()]
      },
    )
    expect(done('clicar')).toBe(0)
    expect(results()[1]?.conteudo).toContain('took over your screen')
  })
})

describe('screen handed back, through the tool bridge', () => {
  const clickArgs = { alvo: 'Send' }
  const codeIn = (answer: { texto: string }) => answer.texto.match(/releitura: "([0-9a-f]+)"/)?.[1]

  test('a read and a click planned together leave the click out', async () => {
    const { run, handBack, done } = prepare('claude-code')
    let code: string | undefined
    let blockedClicks = -1
    await run(async (bridge) => {
      await bridge?.chama('navegador_ler', {})
      await handBack()
      const read = await bridge?.chama('navegador_ler', {})
      const blocked = await bridge?.chama('navegador_clicar', clickArgs)
      blockedClicks = done('clicar')
      code = blocked && codeIn(blocked)
      expect(read && codeIn(read)).toBe(code)
      await bridge?.chama('navegador_clicar', { ...clickArgs, releitura: code })
      await bridge?.chama('navegador_clicar', clickArgs)
      return []
    })
    expect(code).toBeDefined()
    expect(blockedClicks).toBe(0)
    expect(done('clicar')).toBe(2)
  })

  test('two clicks planned together are both left out', async () => {
    const { run, handBack, done } = prepare('claude-code')
    const answers: string[] = []
    await run(async (bridge) => {
      await handBack()
      for (let i = 0; i < 2; i++)
        answers.push((await bridge?.chama('navegador_clicar', clickArgs))?.texto ?? '')
      return []
    })
    expect(done('clicar')).toBe(0)
    for (const answer of answers) expect(answer).toMatch(NOTICE)
  })

  test('opening and restarting the browser wait for a new look', async () => {
    const { run, handBack, orders } = prepare('claude-code')
    await run(async (bridge) => {
      await handBack()
      await bridge?.chama('navegador_abrir', { url: 'https://93.184.216.34' })
      await bridge?.chama('navegador_reiniciar', {})
      return []
    })
    expect(orders.filter((o) => o.tipo === 'navegador' || o.tipo === 'navegador-fecha')).toHaveLength(0)
  })

  test('a code from before a second return is refused', async () => {
    const { run, handBack, done } = prepare('claude-code')
    await run(async (bridge) => {
      await handBack()
      const first = await bridge?.chama('navegador_ler', {})
      await handBack()
      await bridge?.chama('navegador_clicar', { ...clickArgs, releitura: first && codeIn(first) })
      return []
    })
    expect(done('clicar')).toBe(0)
  })
})
