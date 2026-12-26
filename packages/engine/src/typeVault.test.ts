/**
 * O agente que recebeu um login do cofre consegue usá-lo na tela sem ver o valor, mesmo com o
 * cofre só em leitura. Sem rede: o provedor segue um roteiro e a máquina é falsa.
 */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import type { Agent, Id, Order } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { AccountError, ProviderError } from './accountError'
import { Engine } from './engine'
import type { EngineMachines, EngineOptions } from './engine/base'
import type { Call, Provider, RequestRecord, ResponseRecord } from './history'
import { type Context, inPage } from './tools/common'

const PASSWORD = 'S3nh4-do-homolog'
const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

function prepare(
  calls: Call[],
  vaultAccess: 'read' | 'write' | 'none' = 'read',
  page: {
    url: string
    texto?: string
    valor?: string
    naTela?: string[]
    naTelaCortada?: boolean
    naTelaIlegivel?: boolean
    readFailsAfterTyping?: boolean
    feito?: string
    links?: readonly { texto: string; href: string }[]
    rotulo?: string
  } = {
    url: 'https://homolog.x',
  },
  pageOutsideFailure?: string,
  secret = PASSWORD,
  providerFailure?: string | Error,
  extra: Partial<EngineOptions> = {},
) {
  const dataDir = temporaryFolder('broto-cofre-digitar-')
  folders.push(dataDir)
  const db = new Db()
  const p = db.createPerson('ana@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const machine = db.createMachine({ workspaceId: w.id, nome: 'Este servidor', tipo: 'server' }, 'h')
  const seen: RequestRecord[] = []
  let i = 0
  const provider: Provider = {
    async responde(ask: RequestRecord): Promise<ResponseRecord> {
      seen.push(ask)
      const c = calls[i++]
      if (!c && providerFailure)
        throw typeof providerFailure === 'string' ? new Error(providerFailure) : providerFailure
      return { texto: c ? '' : 'pronto', chamadas: c ? [c] : [], uso: { entrada: 1, saida: 1 } }
    },
  }
  const orders: Order[] = []
  const central: EngineMachines = {
    enabled: () => true,
    assumedBy: () => null,
    wait: async () => {},
    async request<T>(_m: Id, o: Order) {
      orders.push(o)
      const typed = orders.some((x) => x.tipo === 'pagina' && x.acao === 'preencher')
      if (o.tipo === 'pagina' && o.acao === 'ler' && typed && page.readFailsAfterTyping)
        throw new Error('page took too long')
      if (o.tipo === 'pagina')
        return {
          feito: page.feito ?? 'Preenchi "Senha".',
          // uma página mal feita que mostra o que foi digitado não pode vazar o valor
          pagina: {
            url: page.url,
            titulo: 'Entrar',
            texto: page.texto ?? `Senha: ${PASSWORD}`,
            links: page.links ?? [],
            campos:
              page.valor || page.rotulo
                ? [{ tipo: 'text', nome: 'senha', rotulo: page.rotulo ?? 'Senha', valor: page.valor }]
                : [],
            ...(page.naTela ? { naTela: page.naTela } : {}),
            ...(page.naTelaCortada ? { naTelaCortada: true } : {}),
            ...(page.naTelaIlegivel ? { naTelaIlegivel: true } : {}),
          },
        } as T
      if (pageOutsideFailure) throw new Error(pageOutsideFailure)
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
    maquinaPadrao: () => machine.id,
    cofre: async () => secret,
    ...extra,
  })
  const lia = db.createAgent(w.id, {
    nome: 'Lia',
    funcao: 'QA',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { conversations: 'write', computer: 'write', cofre: vaultAccess },
    responsavelId: p.id,
  })
  db.createVaultItem(
    {
      workspaceId: w.id,
      tipo: 'login',
      nome: 'homolog',
      site: 'https://homolog.x',
      usuario: 'qa@x',
      descricao: '',
      agentes: [lia.id],
      criadoPor: p.id,
    },
    'cifrado',
  )
  for (const [nome, site] of [
    ['LOOSE_TOKEN', ''],
    ['SITE_TOKEN', 'https://homolog.x/settings'],
  ] as const)
    db.createVaultItem(
      {
        workspaceId: w.id,
        tipo: 'chave',
        nome,
        site,
        usuario: '',
        descricao: '',
        agentes: [lia.id],
        criadoPor: p.id,
      },
      'cifrado',
    )
  const conversation = engine.direct(w.id, p.id, lia)
  const request = (text: string) => {
    db.createMessage({ conversaId: conversation.id, autorTipo: 'person', autorId: p.id, texto: text })
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: lia.id,
      conversaId: conversation.id,
      pedido: text,
      pessoaId: p.id,
    })
    engine.enqueue(e)
    return e
  }
  // pede o ok da pessoa (risco médio) e segue com ele
  const approveEverything = async () => {
    await engine.idle()
    for (const app of db.approvals(w.id, 'pending')) engine.decide(app.id, 'approved', p.id)
    await engine.idle()
  }
  return {
    motor: engine,
    db,
    pede: request,
    vistos: seen,
    ordens: orders,
    aprovaTudo: approveEverything,
    central,
    lia,
  }
}

const names = (p?: RequestRecord) => (p?.ferramentas ?? []).map((f) => f.nome)

describe('cofre_digitar', () => {
  test('with the vault on read, the agent can type the login it received', async () => {
    const { motor, pede, vistos } = prepare([])
    pede('teste o login')
    await motor.idle()
    expect(names(vistos[0])).toEqual(expect.arrayContaining(['cofre_listar', 'cofre_pedir', 'cofre_digitar']))
  })

  test('without vault access, no typing', async () => {
    const { motor, pede, vistos } = prepare([], 'none')
    pede('teste o login')
    await motor.idle()
    expect(names(vistos[0])).not.toContain('cofre_digitar')
  })

  test('in the page field: the password goes to the browser and never returns to the agent', async () => {
    const { pede, vistos, ordens, aprovaTudo } = prepare([
      {
        id: 'c1',
        nome: 'cofre_digitar',
        argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha', enviar: true },
      },
    ])
    pede('entre no homolog')
    await aprovaTudo()
    const order = ordens.find((o) => o.tipo === 'pagina' && o.acao === 'preencher') as Extract<
      Order,
      { tipo: 'pagina' }
    >
    expect(order).toMatchObject({
      acao: 'preencher',
      alvo: 'Senha',
      texto: PASSWORD,
      enviar: true,
      campo: 'senha',
    })
    // com senha a resposta é só texto: a foto da tela poderia mostrar o valor
    expect(ordens.some((o) => o.tipo === 'tela')).toBe(false)
    expect(JSON.stringify(vistos.at(-1)?.turnos)).not.toContain('iVBORw0KGgo=')
    const after = JSON.stringify(vistos.at(-1)?.turnos)
    expect(after).toContain('Put the password of \\"homolog\\" in the field \\"Senha\\" and submitted')
    expect(after).not.toContain(PASSWORD)
  })

  test('a failure that echoes a vault value hides it in the run details', async () => {
    const { db, pede, aprovaTudo } = prepare(
      [
        {
          id: 'c1',
          nome: 'cofre_digitar',
          argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha' },
        },
      ],
      'read',
      undefined,
      undefined,
      PASSWORD,
      `bad request near ${PASSWORD}`,
    )
    const run = pede('entre no homolog')
    await aprovaTudo()
    expect(db.getRun(run.id)?.estado).toBe('failed')
    expect(db.getRun(run.id)?.erro).toContain('bad request near')
    expect(db.getRun(run.id)?.erro).not.toContain(PASSWORD)
  })

  test('a provider refusal that echoes a vault value hides it in the problem record and in the log', async () => {
    const problems: string[] = []
    const logged: string[] = []
    const record = (m: string, f?: Record<string, unknown>) => logged.push(`${m} ${JSON.stringify(f)}`)
    const { pede, aprovaTudo } = prepare(
      [
        {
          id: 'c1',
          nome: 'cofre_digitar',
          argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha' },
        },
      ],
      'read',
      undefined,
      undefined,
      PASSWORD,
      new AccountError('falha_do_provedor', 'Acme', `refused near ${PASSWORD}`),
      {
        registraErro: (_ws, e) => problems.push(e.mensagem),
        log: { info: record, warn: record, error: record },
      },
    )
    pede('entre no homolog')
    await aprovaTudo()
    expect(problems.join()).toContain('refused near')
    expect(problems.join()).not.toContain(PASSWORD)
    expect(logged.join()).toContain('refused near')
    expect(logged.join()).not.toContain(PASSWORD)
  })

  test('a long generic refusal is kept short and masked at the cut, in the run and in other calls', async () => {
    const refusal = new ProviderError(
      'Acme responded 400',
      `${'x'.repeat(292)}${PASSWORD} ${'y'.repeat(5000)}`,
    )
    const { pede, aprovaTudo, db, motor, lia } = prepare(
      [
        {
          id: 'c1',
          nome: 'cofre_digitar',
          argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha' },
        },
      ],
      'read',
      undefined,
      undefined,
      PASSWORD,
      refusal,
    )
    const run = pede('entre no homolog')
    await aprovaTudo()
    const saved = db.getRun(run.id)?.erro ?? ''
    expect(db.getRun(run.id)?.estado).toBe('failed')
    expect(saved.length).toBeLessThan(340)
    expect(saved).not.toContain(PASSWORD.slice(0, 6))
    const other = await motor
      .provider(lia)
      .responde({ sistema: 's', turnos: [], ferramentas: [], modelo: 'demo', pasta: '.', esforco: 'medium' })
      .catch((e: Error) => e)
    expect((other as Error).message).toContain('Acme responded 400')
    expect((other as Error).stack).not.toContain(PASSWORD.slice(0, 6))
  })

  test('without a page field, types where the cursor is', async () => {
    const { pede, ordens, aprovaTudo } = prepare([
      { id: 'c1', nome: 'cofre_digitar', argumentos: { nome: 'homolog', campo: 'usuario' } },
    ])
    pede('entre no homolog')
    await aprovaTudo()
    expect(ordens.find((o) => o.tipo === 'teclado')).toMatchObject({ texto: 'qa@x' })
  })

  test('without a page field and with the machine offline, fails right away instead of waiting for it', async () => {
    const { pede, vistos, ordens, aprovaTudo, central } = prepare([
      { id: 'c1', nome: 'cofre_digitar', argumentos: { nome: 'homolog', campo: 'usuario' } },
    ])
    const waits: Id[] = []
    Object.assign(central, {
      enabled: () => false,
      async wait(id: Id) {
        waits.push(id)
      },
    })
    pede('entre no homolog')
    await aprovaTudo()
    expect(waits).toEqual([])
    expect(ordens.some((o) => o.tipo === 'teclado')).toBe(false)
    expect(JSON.stringify(vistos.at(-1)?.turnos)).toContain('your machine is off right now')
  })

  test('a password and key without a page field do not generate blind typing', async () => {
    const { pede, vistos, ordens, aprovaTudo } = prepare([
      { id: 'c1', nome: 'cofre_digitar', argumentos: { nome: 'homolog', campo: 'senha' } },
    ])
    pede('entre no homolog')
    await aprovaTudo()
    expect(ordens.some((o) => o.tipo === 'teclado')).toBe(false)
    expect(JSON.stringify(vistos.at(-1)?.turnos)).toContain('only go in with campo_da_pagina')
    expect(JSON.stringify(vistos.at(-1)?.turnos)).not.toContain(PASSWORD)
  })

  test('the login is not typed on another page: nothing is filled', async () => {
    const { pede, vistos, ordens, aprovaTudo } = prepare(
      [
        {
          id: 'c1',
          nome: 'cofre_digitar',
          argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha' },
        },
      ],
      'read',
      { url: 'https://evil.example/entrar' },
    )
    pede('entre no homolog')
    await aprovaTudo()
    expect(ordens.some((o) => o.tipo === 'pagina' && o.acao === 'preencher')).toBe(false)
    expect(ordens.some((o) => o.tipo === 'teclado')).toBe(false)
    expect(JSON.stringify(vistos.at(-1)?.turnos)).toContain('only works on homolog.x')
  })

  test("the item's site goes in the order, for the page to check again", async () => {
    const { pede, ordens, aprovaTudo } = prepare([
      {
        id: 'c1',
        nome: 'cofre_digitar',
        argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha' },
      },
    ])
    pede('entre no homolog')
    await aprovaTudo()
    const order = ordens.find((o) => o.tipo === 'pagina' && o.acao === 'preencher')
    expect(order).toMatchObject({ site: 'homolog.x' })
  })

  test("without a page field, a user typed only on the item's site", async () => {
    const { pede, ordens, aprovaTudo } = prepare(
      [{ id: 'c1', nome: 'cofre_digitar', argumentos: { nome: 'homolog', campo: 'usuario' } }],
      'read',
      { url: 'https://outro.site' },
    )
    pede('entre no homolog')
    await aprovaTudo()
    expect(ordens.some((o) => o.tipo === 'teclado')).toBe(false)
  })

  test('after using the password, the page reading and the photo do not show it (show password)', async () => {
    const { pede, vistos, ordens, aprovaTudo } = prepare(
      [
        {
          id: 'c1',
          nome: 'cofre_digitar',
          argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha' },
        },
        { id: 'c2', nome: 'browser_read', argumentos: {} },
        { id: 'c3', nome: 'screen_view', argumentos: {} },
      ],
      'read',
      { url: 'https://homolog.x', texto: 'tudo certo', valor: PASSWORD },
    )
    pede('entre no homolog')
    await aprovaTudo()
    const end = JSON.stringify(vistos.at(-1)?.turnos)
    expect(end).not.toContain(PASSWORD)
    expect(end).not.toContain('iVBORw0KGgo=')
    expect(end).toContain('I did not take the picture')
    expect(ordens.filter((o) => o.tipo === 'tela')).toHaveLength(0)
  })

  const longSecret = `sk-${'a1B2c3D4'.repeat(40)}`

  for (const [name, naTela, naTelaCortada, taken] of [
    ['a value only in the full reading blocks the photo', ['ok', longSecret], false, false],
    ['a page without the value still allows the photo', ['ok', 'nothing here'], false, true],
    ['a cut reading does not produce a photo', ['ok'], true, false],
  ] as const)
    test(name, async () => {
      const { pede, vistos, ordens, aprovaTudo } = prepare(
        [
          {
            id: 'c1',
            nome: 'cofre_digitar',
            argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha' },
          },
          { id: 'c2', nome: 'screen_view', argumentos: {} },
        ],
        'read',
        {
          url: 'https://homolog.x',
          texto: 'ok',
          valor: longSecret.slice(0, 200),
          naTela: [...naTela],
          naTelaCortada,
        },
        undefined,
        longSecret,
      )
      pede('entre no homolog')
      await aprovaTudo()
      expect(ordens.some((o) => o.tipo === 'tela')).toBe(taken)
      expect(JSON.stringify(vistos.at(-1)?.turnos)).not.toContain(longSecret)
    })

  for (const [name, state] of [
    ['a link label', { links: [{ texto: longSecret.slice(0, 80), href: 'https://homolog.x/a' }] }],
    ['a field label after other text', { rotulo: `key: ${longSecret}`.slice(0, 80) }],
    ['the action report', { feito: `Preenchi "${longSecret.slice(0, 80)}".` }],
  ] as const)
    test(`long value in ${name}`, async () => {
      const { pede, vistos, aprovaTudo } = prepare(
        [
          {
            id: 'c1',
            nome: 'cofre_digitar',
            argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha' },
          },
          { id: 'c2', nome: 'browser_click', argumentos: { alvo: 'Entrar' } },
        ],
        'read',
        { url: 'https://homolog.x', texto: 'ok', naTela: ['ok'], ...state },
        undefined,
        longSecret,
      )
      pede('entre no homolog')
      await aprovaTudo()
      expect(JSON.stringify(vistos.at(-1)?.turnos)).not.toContain(longSecret.slice(0, 40))
    })

  const earlier = `${longSecret} `.repeat(12)
  const shown = 14_900
  const cutPageText = `${earlier}${'x'.repeat(shown - earlier.length)}${longSecret}`.slice(0, 15_000)

  test('long value at the end of the page text', async () => {
    const { pede, vistos, aprovaTudo } = prepare(
      [
        {
          id: 'c1',
          nome: 'cofre_digitar',
          argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha' },
        },
        { id: 'c2', nome: 'browser_read', argumentos: {} },
      ],
      'read',
      { url: 'https://homolog.x', texto: cutPageText, naTela: ['ok'] },
      undefined,
      longSecret,
    )
    pede('entre no homolog')
    await aprovaTudo()
    const end = JSON.stringify(vistos.at(-1)?.turnos)
    expect(end).toContain('xxxx')
    expect(end).not.toContain(longSecret.slice(0, 40))
  })

  test('long value cut in a field value', async () => {
    const { pede, aprovaTudo, central, db, lia } = prepare(
      [
        {
          id: 'c1',
          nome: 'cofre_digitar',
          argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha' },
        },
      ],
      'read',
      { url: 'https://homolog.x', texto: 'ok', valor: longSecret.slice(0, 200) },
      undefined,
      longSecret,
    )
    pede('entre no homolog')
    await aprovaTudo()
    const ctx = {
      db,
      agente: lia,
      execucao: { conversaId: null },
      maquina: { id: 'm', central },
    } as unknown as Context
    const read = await inPage(ctx, { acao: 'ler' })
    expect(read.pagina.campos[0]?.valor).toBe('••••')
  })

  for (const [name, state] of [
    ['a failed reading does not produce a photo', { readFailsAfterTyping: true }],
    ['a frame that cannot be read does not produce a photo', { naTelaIlegivel: true }],
  ] as const)
    test(name, async () => {
      const { pede, ordens, aprovaTudo } = prepare(
        [
          {
            id: 'c1',
            nome: 'cofre_digitar',
            argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha' },
          },
          { id: 'c2', nome: 'screen_view', argumentos: {} },
        ],
        'read',
        { url: 'https://homolog.x', texto: 'ok', ...state },
      )
      pede('entre no homolog')
      await aprovaTudo()
      expect(ordens.some((o) => o.tipo === 'pagina' && o.acao === 'preencher')).toBe(true)
      expect(ordens.some((o) => o.tipo === 'tela')).toBe(false)
    })

  test("after using the password, another tool's error does not return it to the agent", async () => {
    const { pede, vistos, aprovaTudo } = prepare(
      [
        {
          id: 'c1',
          nome: 'cofre_digitar',
          argumentos: { nome: 'homolog', campo: 'senha', campo_da_pagina: 'Senha' },
        },
        { id: 'c2', nome: 'screen_click', argumentos: { x: 10, y: 10 } },
      ],
      'read',
      { url: 'https://homolog.x', texto: 'tudo certo' },
      `a tela travou com o campo mostrando ${PASSWORD}`,
    )
    pede('entre no homolog')
    await aprovaTudo()
    const end = JSON.stringify(vistos.at(-1)?.turnos)
    expect(end).toContain('a tela travou')
    expect(end).not.toContain(PASSWORD)
  })

  const keyCall = (nome: string, campo = 'senha'): Call => ({
    id: 'c1',
    nome: 'cofre_digitar',
    argumentos: { nome, campo, campo_da_pagina: 'Token' },
  })

  for (const campo of ['senha', 'usuario'])
    test(`a key without a site never goes into a page (campo ${campo})`, async () => {
      const { pede, vistos, ordens, aprovaTudo } = prepare([keyCall('LOOSE_TOKEN', campo)])
      pede('cole o token')
      await aprovaTudo()
      expect(ordens.some((o) => o.tipo === 'pagina' && o.acao === 'preencher')).toBe(false)
      expect(ordens.some((o) => o.tipo === 'teclado')).toBe(false)
      expect(JSON.stringify(vistos.at(-1)?.turnos)).toContain('has no site in the vault')
    })

  test('a key is not filled on another site', async () => {
    const { pede, vistos, ordens, aprovaTudo } = prepare([keyCall('SITE_TOKEN')], 'read', {
      url: 'https://homolog.x.evil.example/',
    })
    pede('cole o token')
    await aprovaTudo()
    expect(ordens.some((o) => o.tipo === 'pagina' && o.acao === 'preencher')).toBe(false)
    expect(JSON.stringify(vistos.at(-1)?.turnos)).toContain('only works on homolog.x')
  })

  for (const url of ['https://homolog.x/tokens', 'https://app.homolog.x/'])
    test(`a key is filled on its site, with the site in the order (${url})`, async () => {
      const { pede, vistos, ordens, aprovaTudo } = prepare([keyCall('SITE_TOKEN')], 'read', { url })
      pede('cole o token')
      await aprovaTudo()
      const order = ordens.find((o) => o.tipo === 'pagina' && o.acao === 'preencher')
      expect(order).toMatchObject({ site: 'homolog.x', texto: PASSWORD, campo: 'senha' })
      expect(JSON.stringify(vistos.at(-1)?.turnos)).not.toContain(PASSWORD)
    })
})
