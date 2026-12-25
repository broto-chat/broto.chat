import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { connectMachine } from '../../machine/src/connect'
import { resources, viewOnlyFilter } from '../../machine/src/screen'
import { createApp } from './app'
import { hashPassword } from './auth'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-maq-')
const database = new Db()
let app: ReturnType<typeof createApp>
let srv: ReturnType<typeof Bun.serve>
let base = ''
let cookie = ''
let ws = ''
let machine: ReturnType<typeof connectMachine> | null = null

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any
const request = async (
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; dados: Json }> => {
  const r = await fetch(`${base}${path}`, {
    method: method,
    headers: { 'content-type': 'application/json', cookie },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  const type = r.headers.get('content-type') ?? ''
  return { status: r.status, dados: type.includes('json') ? await r.json() : await r.text() }
}
const until = async (f: () => boolean | Promise<boolean>, ms = 8000) => {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await f()) return true
    await Bun.sleep(50)
  }
  return false
}

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
  app = createApp({ config: cfg, db: database, cifra: await createCipher('y'.repeat(32)) })
  srv = Bun.serve({
    port: 0,
    fetch(req, s) {
      if (app.maquinas.upgrade(req, s)) return undefined
      return app.app.fetch(req)
    },
    websocket: app.maquinas.websocket,
  })
  base = `http://localhost:${srv.port}`
  const r = await request('POST', '/api/account/signup', {
    nome: 'Rita Souza',
    email: 'rita@ex.com',
    senha: '12345678',
  })
  ws = r.dados.workspaces[0].id
})

afterAll(() => {
  machine?.para()
  app.maquinas.encerra()
  app.encerra()
  srv.stop(true)
  rmSync(dir, { recursive: true, force: true })
})

describe('machines', () => {
  test('a connected machine connects with the token, runs commands and disappears when removed', async () => {
    const r = await request('POST', `/api/w/${ws}/machines`, { nome: 'Notebook', tipo: 'conectada' })
    expect(r.status).toBe(201)
    expect(r.dados.comando).toContain(r.dados.token)
    const id = r.dados.maquina.id
    machine = connectMachine({ servidor: base, token: r.dados.token, raiz: join(dir, 'm') })
    expect(await until(() => app.maquinas.enabled(id))).toBe(true)
    expect(await until(() => database.machine(id)?.estado === 'connected')).toBe(true)
    expect(database.machine(id)?.sistema?.cpus).toBeGreaterThan(0)
    const e = await app.maquinas.exec(id, {
      agente: 'a1',
      comando: 'echo oi-$FULANO; pwd',
      env: { FULANO: 'rita' },
    })
    expect(e.codigo).toBe(0)
    expect(e.saida).toContain('oi-rita')
    expect(e.saida).toContain(join(dir, 'm', 'agentes', 'a1'))
  })

  test('machine ping has a pong: it checks the connection without dropping the commands', async () => {
    const r = await request('POST', `/api/w/${ws}/machines`, { nome: 'Ping', tipo: 'conectada' })
    const c = new WebSocket(
      `${base.replace('http', 'ws')}/api/machine/channel?token=${encodeURIComponent(r.dados.token)}`,
    )
    const pong = new Promise<unknown>((ok) => {
      c.onmessage = (e) => {
        const m = JSON.parse(String(e.data))
        if (m.t === 'pong') ok(m.n)
      }
    })
    await new Promise((ok) => {
      c.onopen = ok
    })
    c.send(JSON.stringify({ t: 'ping', n: 7 }))
    expect(await pong).toBe(7)
    c.close()
  })

  test('health, order log and restart', async () => {
    const maq = (await request('GET', `/api/w/${ws}/machines`)).dados[0]
    const s = await request('GET', `/api/w/${ws}/machines/${maq.id}/health`)
    expect(s.status).toBe(200)
    expect(s.dados.memoriaMb).toBeGreaterThan(0)
    expect(s.dados.ligadaHa).toBeGreaterThan(0)
    const r = (await request('GET', `/api/w/${ws}/machines/${maq.id}/log`)).dados
    expect(r.ordens[0].resumo).toContain('Rodou: echo oi-$FULANO')
    expect(r.eventos.some((e: { tipo: string }) => e.tipo === 'maquina.ligou')).toBe(true)
    expect((await request('POST', `/api/w/${ws}/machines/${maq.id}/restart`)).status).toBe(200)
    // reconecta sozinha
    await Bun.sleep(300)
    expect(await until(() => app.maquinas.enabled(maq.id))).toBe(true)
  })

  test('wrong token is refused', async () => {
    const m = connectMachine({ servidor: base, token: 'nada', raiz: join(dir, 'x') })
    await Bun.sleep(400)
    expect(app.maquinas.enabled('nada')).toBe(false)
    m.para()
  })

  test('the agent runs a command on the machine with a vault key and the output does not show the value', async () => {
    const list = (await request('GET', `/api/w/${ws}/machines`)).dados
    const maq = list[0]
    const w = await request('GET', `/api/w/${ws}`)
    const seiva = w.dados.agentes[0]
    await request('PATCH', `/api/w/${ws}/agents/${seiva.id}`, {
      maquinaId: maq.id,
      acessos: { ...seiva.acessos, comandos: 'escrever', cofre: 'escrever' },
      sempreAprovado: ['rodar_comando'],
    })
    const c = await request('POST', `/api/w/${ws}/vault`, {
      tipo: 'chave',
      nome: 'TOKEN_X',
      valor: 'segredo-123456',
    })
    expect(c.status).toBe(201)
    expect(JSON.stringify(c.dados)).not.toContain('segredo-123456')
    const lowercase = await request('POST', `/api/w/${ws}/vault`, {
      tipo: 'chave',
      nome: 'token',
      valor: 'x',
    })
    expect(lowercase.status).toBe(400)
    const { FERRAMENTAS } = await import('@broto/engine')
    const execute = FERRAMENTAS.find((f) => f.nome === 'rodar_comando')
    const agent = database.agent(seiva.id)
    if (!execute || !agent) throw new Error('faltou algo')
    const output = await execute.executa(
      {
        db: database,
        agente: agent,
        execucao: database.createRun({ workspaceId: ws, agenteId: agent.id, pedido: 'x' }),
        pasta: join(dir, 'p'),
        avisa: () => {},
        partes: [],
        enfileira: () => {},
        maquina: { id: maq.id, central: app.maquinas },
        cofre: async (id) => {
          const v = database.vaultValue(id)
          return v ? (await createCipher('y'.repeat(32))).decifra(v) : null
        },
      },
      { comando: 'echo "o token é $TOKEN_X"', segredos: ['TOKEN_X'] },
    )
    expect(String(output)).toContain('o token é ••••')
    expect(String(output)).not.toContain('segredo-123456')
    expect(database.vaultItemByName(ws, 'TOKEN_X')?.usadoEm).toBeGreaterThan(0)
  })

  test('screen use: 120 s window, server time and title only of a conversation the person sees', async () => {
    const maq = (await request('GET', `/api/w/${ws}/machines`)).dados[0]
    const agentEntry = database.agents(ws)[0]?.id ?? ''
    const pid = database.members(ws)[0]?.id ?? ''
    const my = database.createConversation(ws, 'channel', 'meu-canal', [{ tipo: 'person', id: pid }])
    const foreign = database.createConversation(ws, 'channel', 'segredo', [])
    // a máquina anota o uso antes de agir: a ação pode falhar sem tela, o aviso fica
    await app.maquinas
      .request(maq.id, { tipo: 'teclado', agente: agentEntry, conversa: my.id, texto: 'x' })
      .catch(() => {})
    await app.maquinas
      .request(maq.id, { tipo: 'teclado', agente: agentEntry, conversa: foreign.id, texto: 'y' })
      .catch(() => {})
    const r = await request('GET', `/api/w/${ws}/machines/${maq.id}/screen/${agentEntry}/usage`)
    expect(r.status).toBe(200)
    expect(r.dados.janelaMs).toBe(120_000)
    expect(Math.abs(r.dados.agora - Date.now())).toBeLessThan(5000)
    expect(r.dados.recentes.length).toBe(2)
    expect(r.dados.atual.conversaTitulo).toBeUndefined()
    expect(r.dados.atual.conversaId).toBeNull()
    const myUsage = r.dados.recentes.find((u: Json) => u.conversaId === my.id)
    expect(myUsage.conversaTitulo).toBe(my.nome)
    expect(JSON.stringify(r.dados)).not.toContain('segredo')
  })

  test('taking over the screen through the person path records tela.assumida; just viewing does not', async () => {
    const id = (await request('GET', `/api/w/${ws}/machines`)).dados[0].id
    const agentEntry = database.agents(ws)[0]?.id ?? ''
    const doOpen = async (mode: string) => {
      const v = new WebSocket(
        `${base.replace('http', 'ws')}/api/w/${ws}/machines/${id}/screen/${agentEntry}?modo=${mode}`,
        {
          headers: { cookie },
        } as never,
      )
      await new Promise<void>((ok, failure) => {
        v.onopen = () => ok()
        v.onerror = () => failure(new Error('ws'))
      })
      return v
    }
    const before = database.events(ws, 50, { tipo: 'tela.' }).length
    const see = await doOpen('ver')
    await Bun.sleep(200)
    see.close()
    expect(database.events(ws, 50, { tipo: 'tela.' }).length).toBe(before)
    const assume = await doOpen('assumir')
    expect(await until(() => database.events(ws, 50, { tipo: 'tela.' }).length === before + 1)).toBe(true)
    assume.close()
    const e = database.events(ws, 50, { tipo: 'tela.assumida' })[0]
    expect(e?.atorTipo).toBe('person')
    expect(e?.dados).toMatchObject({ maquinaId: id, agenteId: agentEntry })
  })

  test('returning the screen records the moment and who was in control; just viewing does not (#651)', async () => {
    const id = (await request('GET', `/api/w/${ws}/machines`)).dados[0].id
    const agentEntry = database.agents(ws)[0]?.id ?? ''
    const doOpen = async (mode: string) => {
      const v = new WebSocket(
        `${base.replace('http', 'ws')}/api/w/${ws}/machines/${id}/screen/${agentEntry}?modo=${mode}`,
        { headers: { cookie } } as never,
      )
      await new Promise<void>((ok, failure) => {
        v.onopen = () => ok()
        v.onerror = () => failure(new Error('ws'))
      })
      return v
    }
    const before = database.screenReturn(ws, id, agentEntry)
    const nEvents = database.events(ws, 50, { tipo: 'tela.devolvida' }).length
    const see = await doOpen('ver')
    see.close()
    await Bun.sleep(200)
    expect(database.screenReturn(ws, id, agentEntry)).toEqual(before)
    await Bun.sleep(5)
    const a1 = await doOpen('assumir')
    await Bun.sleep(100)
    a1.close()
    expect(await until(() => (database.screenReturn(ws, id, agentEntry)?.em ?? 0) > (before?.em ?? 0))).toBe(
      true,
    )
    const d1 = database.screenReturn(ws, id, agentEntry)
    expect(d1?.pessoaId).toBeTruthy()
    await Bun.sleep(20)
    const a2 = await doOpen('assumir')
    await Bun.sleep(100)
    a2.close()
    expect(await until(() => (database.screenReturn(ws, id, agentEntry)?.em ?? 0) > (d1?.em ?? 0))).toBe(true)
    const r = await request('GET', `/api/w/${ws}/machines/${id}/screen/${agentEntry}`)
    expect(r.dados.devolucao.em).toBe(database.screenReturn(ws, id, agentEntry)?.em)
    expect(database.events(ws, 50, { tipo: 'tela.devolvida' }).length).toBe(nEvents + 2)
    // outro workspace, outra máquina ou outro agente: nada
    expect(database.screenReturn('outro-ws', id, agentEntry)).toBeNull()
    expect(database.screenReturn(ws, 'outra-maquina', agentEntry)).toBeNull()
    expect(database.screenReturn(ws, id, 'outro-agente')).toBeNull()
  })

  test('the view-only filter lets screen requests through and drops keyboard and mouse', () => {
    const f = viewOnlyFilter()
    const start = Buffer.concat([Buffer.from('RFB 003.008\n'), Buffer.from([1]), Buffer.from([1])])
    const requestScreen = Buffer.from([3, 0, 0, 0, 0, 0, 5, 0, 3, 32])
    const key = Buffer.from([4, 1, 0, 0, 0, 0, 0, 0x61])
    const mouse = Buffer.from([5, 1, 0, 10, 0, 10])
    const cerca = Buffer.from([248, 0, 0, 0, 0, 0, 0, 1, 2, 7, 7])
    const continuo = Buffer.from([150, 1, 0, 0, 0, 0, 5, 0, 3, 32])
    const output = Buffer.concat([
      f(Buffer.concat([start, requestScreen.subarray(0, 4)])),
      f(Buffer.concat([requestScreen.subarray(4), key, mouse, cerca.subarray(0, 5)])),
      f(Buffer.concat([cerca.subarray(5), continuo, requestScreen])),
    ])
    expect(output).toEqual(Buffer.concat([start, requestScreen, cerca, continuo, requestScreen]))
  })

  test.skipIf(!resources().tela)(
    'tela: foto, teclado e quem assiste pela central',
    async () => {
      const id = (await request('GET', `/api/w/${ws}/machines`)).dados[0].id
      const seiva = (await request('GET', `/api/w/${ws}`)).dados.agentes[0]
      const t = await app.maquinas.screen(id, seiva.id)
      expect(Buffer.from(t.png, 'base64').subarray(1, 4).toString()).toBe('PNG')
      const photo = await fetch(`${base}/api/w/${ws}/machines/${id}/screen/${seiva.id}/photo`, {
        headers: { cookie },
      })
      expect(photo.headers.get('content-type')).toBe('image/png')
      // quem assume a tela recebe o RFB do VNC pela central
      const v = new WebSocket(
        `${base.replace('http', 'ws')}/api/w/${ws}/machines/${id}/screen/${seiva.id}?modo=assumir`,
        {
          headers: { cookie },
        } as never,
      )
      v.binaryType = 'arraybuffer'
      const first = await new Promise<string>((ok, failure) => {
        v.onmessage = (e) => ok(Buffer.from(e.data as ArrayBuffer).toString())
        v.onerror = () => failure(new Error('ws'))
        setTimeout(() => failure(new Error('sem resposta')), 8000)
      })
      expect(first).toStartWith('RFB 003.008')
      expect(await until(() => app.maquinas.assumedBy(id, seiva.id) !== null)).toBe(true)
      v.close()
      expect(await until(() => app.maquinas.assumedBy(id, seiva.id) === null)).toBe(true)
    },
    30_000,
  )

  test.skipIf(!resources().tela || !resources().navegador)(
    'navegador por dentro: lê a página, preenche e clica pelo nome',
    async () => {
      const site = Bun.serve({
        port: 0,
        fetch(req) {
          const u = new URL(req.url)
          if (u.pathname === '/enviado')
            return new Response(`<title>Ok</title><p>Recebido: ${u.searchParams.get('q')}</p>`, {
              headers: { 'content-type': 'text/html; charset=utf-8' },
            })
          return new Response(
            `<title>Busca</title><h1>Busca do teste</h1><a href="/sobre">Sobre nós</a>
            <form action="/enviado"><label>Termo <input name="q"></label><button>Buscar agora</button></form>`,
            { headers: { 'content-type': 'text/html; charset=utf-8' } },
          )
        },
      })
      try {
        const id = (await request('GET', `/api/w/${ws}/machines`)).dados[0].id
        const seiva = (await request('GET', `/api/w/${ws}`)).dados.agentes[0]
        await app.maquinas.request(
          id,
          { tipo: 'navegador', agente: seiva.id, url: `http://127.0.0.1:${site.port}/` },
          60_000,
        )
        // o Chrome leva um instante para escrever a porta de depuração
        let read: Json = null
        await until(async () => {
          read = await app.maquinas
            .request(id, { tipo: 'pagina', agente: seiva.id, acao: 'ler' })
            .catch(() => null)
          return Boolean(read?.pagina?.titulo === 'Busca')
        }, 20_000)
        expect(read.pagina.texto).toContain('Busca do teste')
        expect(read.pagina.links.map((l: Json) => l.texto)).toContain('Sobre nós')
        expect(read.pagina.campos.some((c: Json) => c.nome === 'q')).toBe(true)
        const p: Json = await app.maquinas.request(id, {
          tipo: 'pagina',
          agente: seiva.id,
          acao: 'preencher',
          alvo: 'Termo',
          texto: 'brotos',
        })
        expect(p.feito).toContain('Preenchi')
        const c: Json = await app.maquinas.request(id, {
          tipo: 'pagina',
          agente: seiva.id,
          acao: 'clicar',
          alvo: 'buscar agora',
        })
        expect(c.feito).toContain('Buscar agora')
        expect(
          await until(async () => {
            const r: Json = await app.maquinas
              .request(id, { tipo: 'pagina', agente: seiva.id, acao: 'ler' })
              .catch(() => null)
            return Boolean(r?.pagina?.texto?.includes('Recebido: brotos'))
          }, 10_000),
        ).toBe(true)
      } finally {
        site.stop(true)
      }
    },
    60_000,
  )

  test('returning the screen with an open help request answers the request and the agent goes on (ADR 0059)', async () => {
    const id = (await request('GET', `/api/w/${ws}/machines`)).dados[0].id
    const agentEntry = database.agents(ws)[0]?.id ?? ''
    // as sessões dos testes de antes terminam de fechar (cada devolução chamaria o aoDevolver)
    expect(await until(() => !app.maquinas.assumedBy(id, agentEntry))).toBe(true)
    await Bun.sleep(300)
    const e = database.createRun({ workspaceId: ws, agenteId: agentEntry, pedido: 'veja o site' })
    const approval = database.createApproval({
      workspaceId: ws,
      execucaoId: e.id,
      agenteId: agentEntry,
      conversaId: null,
      ferramenta: 'pedir_ajuda_na_tela',
      argumentos: { o_que: 'Entrar na conta' },
      titulo: 'Preciso de você na tela: Entrar na conta',
      resumo: '',
      risco: 'low',
      motivo: '',
      liberavel: false,
      chamadaId: 'c-ajuda',
    })
    const v = new WebSocket(
      `${base.replace('http', 'ws')}/api/w/${ws}/machines/${id}/screen/${agentEntry}?modo=assumir`,
      {
        headers: { cookie },
      } as never,
    )
    await new Promise<void>((ok, failure) => {
      v.onopen = () => ok()
      v.onerror = () => failure(new Error('ws'))
    })
    await Bun.sleep(100)
    v.close()
    expect(await until(() => database.approval(approval.id)?.estado === 'approved')).toBe(true)
    expect(database.approval(approval.id)?.resposta).toBe('feito')
  })

  test('taking over the screen: only whoever looks after the agent or manages machines; watching, any member (ADR 0059)', async () => {
    const id = (await request('GET', `/api/w/${ws}/machines`)).dados[0].id
    const agentEntry = database.agents(ws)[0]?.id ?? ''
    const bia = database.createPerson('bia-maq@ex.com', 'Bia', await hashPassword('12345678'))
    database.addMember(ws, bia.id, 'member')
    const entered = await fetch(`${base}/api/account/sign-in`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'bia-maq@ex.com', senha: '12345678' }),
    })
    const fromBia = entered.headers.get('set-cookie')?.split(';')[0] ?? ''
    expect(fromBia).toBeTruthy()
    const attempt = (mode: string) =>
      new Promise<boolean>((ok) => {
        const v = new WebSocket(
          `${base.replace('http', 'ws')}/api/w/${ws}/machines/${id}/screen/${agentEntry}?modo=${mode}`,
          {
            headers: { cookie: fromBia },
          } as never,
        )
        v.onopen = () => {
          v.close()
          ok(true)
        }
        v.onerror = () => ok(false)
      })
    expect(await attempt('ver')).toBe(true)
    expect(await attempt('assumir')).toBe(false)
  })

  test('team machine: only this workspace; deleted, the agents keep only the folder (ADR 0059)', async () => {
    const id = (await request('GET', `/api/w/${ws}/machines`)).dados[0].id
    const other = database.createWorkspace('Outro', database.createPerson('zeca@ex.com', 'Zeca', 'x').id)
    const foreign = database.createMachine({ workspaceId: other.id, nome: 'Dele', tipo: 'server' }, 'hx')
    expect(
      (await request('PATCH', `/api/w/${ws}`, { ajustes: { maquinaPadraoId: foreign.id } })).status,
    ).toBe(404)
    const r = await request('PATCH', `/api/w/${ws}`, { ajustes: { maquinaPadraoId: id } })
    expect(r.status).toBe(200)
    expect(database.workspace(ws)?.ajustes.maquinaPadraoId).toBe(id)
  })

  test('removing the machine disconnects it and frees the agents', async () => {
    const id = (await request('GET', `/api/w/${ws}/machines`)).dados[0].id
    expect((await request('DELETE', `/api/w/${ws}/machines/${id}`)).status).toBe(200)
    expect(await until(() => !app.maquinas.enabled(id))).toBe(true)
    expect(database.agents(ws).every((a) => a.maquinaId === null)).toBe(true)
    expect(database.workspace(ws)?.ajustes.maquinaPadraoId).toBeNull()
  })

  test('the machine drops, the agent asks for a command and it runs when the machine comes back (#1027)', async () => {
    const r = await request('POST', `/api/w/${ws}/machines`, { nome: 'Vai e volta', tipo: 'conectada' })
    const id = r.dados.maquina.id
    const connect = () =>
      connectMachine({ servidor: base, token: r.dados.token, raiz: join(dir, 'vai-e-volta') })
    const before = connect()
    expect(await until(() => database.machine(id)?.estado === 'connected')).toBe(true)
    before.para()
    expect(await until(() => !app.maquinas.enabled(id))).toBe(true)

    const { FERRAMENTAS } = await import('@broto/engine')
    const execute = FERRAMENTAS.find((f) => f.nome === 'rodar_comando')
    const agent = database.agents(ws)[0]
    if (!execute || !agent) throw new Error('faltou algo')
    let finished = false
    const output = execute
      .executa(
        {
          db: database,
          agente: agent,
          execucao: database.createRun({ workspaceId: ws, agenteId: agent.id, pedido: 'x' }),
          pasta: join(dir, 'p'),
          avisa: () => {},
          partes: [],
          enfileira: () => {},
          maquina: { id, central: app.maquinas },
        },
        { comando: 'echo voltei' },
      )
      .then(
        (value) => ({ value: String(value), error: null }),
        (e: Error) => ({ value: '', error: e.message }),
      )
      .finally(() => {
        finished = true
      })
    await Bun.sleep(200)
    expect(finished).toBe(false)
    const after = connect()
    try {
      const { value, error } = await output
      expect(error).toBeNull()
      expect(value).toContain('voltei')
    } finally {
      after.para()
    }
  })
})
