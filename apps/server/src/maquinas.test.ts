import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { conectaMaquina } from '../../maquina/src/conecta'
import { filtroSomenteVer, recursos } from '../../maquina/src/tela'
import { createApp } from './app'
import { hashPassword } from './auth'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-maq-')
const banco = new Db()
let app: ReturnType<typeof createApp>
let srv: ReturnType<typeof Bun.serve>
let base = ''
let cookie = ''
let ws = ''
let maquina: ReturnType<typeof conectaMaquina> | null = null

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any
const pede = async (
  metodo: string,
  caminho: string,
  corpo?: unknown,
): Promise<{ status: number; dados: Json }> => {
  const r = await fetch(`${base}${caminho}`, {
    method: metodo,
    headers: { 'content-type': 'application/json', cookie },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  const tipo = r.headers.get('content-type') ?? ''
  return { status: r.status, dados: tipo.includes('json') ? await r.json() : await r.text() }
}
const ate = async (f: () => boolean | Promise<boolean>, ms = 8000) => {
  const fim = Date.now() + ms
  while (Date.now() < fim) {
    if (await f()) return true
    await Bun.sleep(50)
  }
  return false
}

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
  app = createApp({ config: cfg, db: banco, cifra: await createCipher('y'.repeat(32)) })
  srv = Bun.serve({
    port: 0,
    fetch(req, s) {
      if (app.maquinas.upgrade(req, s)) return undefined
      return app.app.fetch(req)
    },
    websocket: app.maquinas.websocket,
  })
  base = `http://localhost:${srv.port}`
  const r = await pede('POST', '/api/account/signup', {
    nome: 'Rita Souza',
    email: 'rita@ex.com',
    senha: '12345678',
  })
  ws = r.dados.workspaces[0].id
})

afterAll(() => {
  maquina?.para()
  app.maquinas.encerra()
  app.encerra()
  srv.stop(true)
  rmSync(dir, { recursive: true, force: true })
})

describe('machines', () => {
  test('a connected machine connects with the token, runs commands and disappears when removed', async () => {
    const r = await pede('POST', `/api/w/${ws}/machines`, { nome: 'Notebook', tipo: 'conectada' })
    expect(r.status).toBe(201)
    expect(r.dados.comando).toContain(r.dados.token)
    const id = r.dados.maquina.id
    maquina = conectaMaquina({ servidor: base, token: r.dados.token, raiz: join(dir, 'm') })
    expect(await ate(() => app.maquinas.ligada(id))).toBe(true)
    expect(await ate(() => banco.machine(id)?.estado === 'connected')).toBe(true)
    expect(banco.machine(id)?.sistema?.cpus).toBeGreaterThan(0)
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
    const r = await pede('POST', `/api/w/${ws}/machines`, { nome: 'Ping', tipo: 'conectada' })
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
    const maq = (await pede('GET', `/api/w/${ws}/machines`)).dados[0]
    const s = await pede('GET', `/api/w/${ws}/machines/${maq.id}/health`)
    expect(s.status).toBe(200)
    expect(s.dados.memoriaMb).toBeGreaterThan(0)
    expect(s.dados.ligadaHa).toBeGreaterThan(0)
    const r = (await pede('GET', `/api/w/${ws}/machines/${maq.id}/log`)).dados
    expect(r.ordens[0].resumo).toContain('Rodou: echo oi-$FULANO')
    expect(r.eventos.some((e: { tipo: string }) => e.tipo === 'maquina.ligou')).toBe(true)
    expect((await pede('POST', `/api/w/${ws}/machines/${maq.id}/restart`)).status).toBe(200)
    // reconecta sozinha
    await Bun.sleep(300)
    expect(await ate(() => app.maquinas.ligada(maq.id))).toBe(true)
  })

  test('wrong token is refused', async () => {
    const m = conectaMaquina({ servidor: base, token: 'nada', raiz: join(dir, 'x') })
    await Bun.sleep(400)
    expect(app.maquinas.ligada('nada')).toBe(false)
    m.para()
  })

  test('the agent runs a command on the machine with a vault key and the output does not show the value', async () => {
    const lista = (await pede('GET', `/api/w/${ws}/machines`)).dados
    const maq = lista[0]
    const w = await pede('GET', `/api/w/${ws}`)
    const seiva = w.dados.agentes[0]
    await pede('PATCH', `/api/w/${ws}/agents/${seiva.id}`, {
      maquinaId: maq.id,
      acessos: { ...seiva.acessos, comandos: 'escrever', cofre: 'escrever' },
      sempreAprovado: ['rodar_comando'],
    })
    const c = await pede('POST', `/api/w/${ws}/vault`, {
      tipo: 'chave',
      nome: 'TOKEN_X',
      valor: 'segredo-123456',
    })
    expect(c.status).toBe(201)
    expect(JSON.stringify(c.dados)).not.toContain('segredo-123456')
    const minusculo = await pede('POST', `/api/w/${ws}/vault`, { tipo: 'chave', nome: 'token', valor: 'x' })
    expect(minusculo.status).toBe(400)
    const { FERRAMENTAS } = await import('@broto/engine')
    const rodar = FERRAMENTAS.find((f) => f.nome === 'rodar_comando')
    const agente = banco.agent(seiva.id)
    if (!rodar || !agente) throw new Error('faltou algo')
    const saida = await rodar.executa(
      {
        db: banco,
        agente,
        execucao: banco.createRun({ workspaceId: ws, agenteId: agente.id, pedido: 'x' }),
        pasta: join(dir, 'p'),
        avisa: () => {},
        partes: [],
        enfileira: () => {},
        maquina: { id: maq.id, central: app.maquinas },
        cofre: async (id) => {
          const v = banco.vaultValue(id)
          return v ? (await createCipher('y'.repeat(32))).decifra(v) : null
        },
      },
      { comando: 'echo "o token é $TOKEN_X"', segredos: ['TOKEN_X'] },
    )
    expect(String(saida)).toContain('o token é ••••')
    expect(String(saida)).not.toContain('segredo-123456')
    expect(banco.vaultItemByName(ws, 'TOKEN_X')?.usadoEm).toBeGreaterThan(0)
  })

  test('screen use: 120 s window, server time and title only of a conversation the person sees', async () => {
    const maq = (await pede('GET', `/api/w/${ws}/machines`)).dados[0]
    const ag = banco.agents(ws)[0]?.id ?? ''
    const pid = banco.members(ws)[0]?.id ?? ''
    const minha = banco.createConversation(ws, 'channel', 'meu-canal', [{ tipo: 'person', id: pid }])
    const alheia = banco.createConversation(ws, 'channel', 'segredo', [])
    // a máquina anota o uso antes de agir: a ação pode falhar sem tela, o aviso fica
    await app.maquinas
      .pede(maq.id, { tipo: 'teclado', agente: ag, conversa: minha.id, texto: 'x' })
      .catch(() => {})
    await app.maquinas
      .pede(maq.id, { tipo: 'teclado', agente: ag, conversa: alheia.id, texto: 'y' })
      .catch(() => {})
    const r = await pede('GET', `/api/w/${ws}/machines/${maq.id}/screen/${ag}/usage`)
    expect(r.status).toBe(200)
    expect(r.dados.janelaMs).toBe(120_000)
    expect(Math.abs(r.dados.agora - Date.now())).toBeLessThan(5000)
    expect(r.dados.recentes.length).toBe(2)
    expect(r.dados.atual.conversaTitulo).toBeUndefined()
    expect(r.dados.atual.conversaId).toBeNull()
    const minhaUso = r.dados.recentes.find((u: Json) => u.conversaId === minha.id)
    expect(minhaUso.conversaTitulo).toBe(minha.nome)
    expect(JSON.stringify(r.dados)).not.toContain('segredo')
  })

  test('taking over the screen through the person path records tela.assumida; just viewing does not', async () => {
    const id = (await pede('GET', `/api/w/${ws}/machines`)).dados[0].id
    const ag = banco.agents(ws)[0]?.id ?? ''
    const abre = async (modo: string) => {
      const v = new WebSocket(
        `${base.replace('http', 'ws')}/api/w/${ws}/machines/${id}/screen/${ag}?modo=${modo}`,
        {
          headers: { cookie },
        } as never,
      )
      await new Promise<void>((ok, falha) => {
        v.onopen = () => ok()
        v.onerror = () => falha(new Error('ws'))
      })
      return v
    }
    const antes = banco.events(ws, 50, { tipo: 'tela.' }).length
    const ver = await abre('ver')
    await Bun.sleep(200)
    ver.close()
    expect(banco.events(ws, 50, { tipo: 'tela.' }).length).toBe(antes)
    const assume = await abre('assumir')
    expect(await ate(() => banco.events(ws, 50, { tipo: 'tela.' }).length === antes + 1)).toBe(true)
    assume.close()
    const e = banco.events(ws, 50, { tipo: 'tela.assumida' })[0]
    expect(e?.atorTipo).toBe('person')
    expect(e?.dados).toMatchObject({ maquinaId: id, agenteId: ag })
  })

  test('returning the screen records the moment and who was in control; just viewing does not (#651)', async () => {
    const id = (await pede('GET', `/api/w/${ws}/machines`)).dados[0].id
    const ag = banco.agents(ws)[0]?.id ?? ''
    const abre = async (modo: string) => {
      const v = new WebSocket(
        `${base.replace('http', 'ws')}/api/w/${ws}/machines/${id}/screen/${ag}?modo=${modo}`,
        { headers: { cookie } } as never,
      )
      await new Promise<void>((ok, falha) => {
        v.onopen = () => ok()
        v.onerror = () => falha(new Error('ws'))
      })
      return v
    }
    const antes = banco.screenReturn(ws, id, ag)
    const nEventos = banco.events(ws, 50, { tipo: 'tela.devolvida' }).length
    const ver = await abre('ver')
    ver.close()
    await Bun.sleep(200)
    expect(banco.screenReturn(ws, id, ag)).toEqual(antes)
    await Bun.sleep(5)
    const a1 = await abre('assumir')
    await Bun.sleep(100)
    a1.close()
    expect(await ate(() => (banco.screenReturn(ws, id, ag)?.em ?? 0) > (antes?.em ?? 0))).toBe(true)
    const d1 = banco.screenReturn(ws, id, ag)
    expect(d1?.pessoaId).toBeTruthy()
    await Bun.sleep(20)
    const a2 = await abre('assumir')
    await Bun.sleep(100)
    a2.close()
    expect(await ate(() => (banco.screenReturn(ws, id, ag)?.em ?? 0) > (d1?.em ?? 0))).toBe(true)
    const r = await pede('GET', `/api/w/${ws}/machines/${id}/screen/${ag}`)
    expect(r.dados.devolucao.em).toBe(banco.screenReturn(ws, id, ag)?.em)
    expect(banco.events(ws, 50, { tipo: 'tela.devolvida' }).length).toBe(nEventos + 2)
    // outro workspace, outra máquina ou outro agente: nada
    expect(banco.screenReturn('outro-ws', id, ag)).toBeNull()
    expect(banco.screenReturn(ws, 'outra-maquina', ag)).toBeNull()
    expect(banco.screenReturn(ws, id, 'outro-agente')).toBeNull()
  })

  test('the view-only filter lets screen requests through and drops keyboard and mouse', () => {
    const f = filtroSomenteVer()
    const inicio = Buffer.concat([Buffer.from('RFB 003.008\n'), Buffer.from([1]), Buffer.from([1])])
    const pedeTela = Buffer.from([3, 0, 0, 0, 0, 0, 5, 0, 3, 32])
    const tecla = Buffer.from([4, 1, 0, 0, 0, 0, 0, 0x61])
    const mouse = Buffer.from([5, 1, 0, 10, 0, 10])
    const cerca = Buffer.from([248, 0, 0, 0, 0, 0, 0, 1, 2, 7, 7])
    const continuo = Buffer.from([150, 1, 0, 0, 0, 0, 5, 0, 3, 32])
    const saida = Buffer.concat([
      f(Buffer.concat([inicio, pedeTela.subarray(0, 4)])),
      f(Buffer.concat([pedeTela.subarray(4), tecla, mouse, cerca.subarray(0, 5)])),
      f(Buffer.concat([cerca.subarray(5), continuo, pedeTela])),
    ])
    expect(saida).toEqual(Buffer.concat([inicio, pedeTela, cerca, continuo, pedeTela]))
  })

  test.skipIf(!recursos().tela)(
    'tela: foto, teclado e quem assiste pela central',
    async () => {
      const id = (await pede('GET', `/api/w/${ws}/machines`)).dados[0].id
      const seiva = (await pede('GET', `/api/w/${ws}`)).dados.agentes[0]
      const t = await app.maquinas.screen(id, seiva.id)
      expect(Buffer.from(t.png, 'base64').subarray(1, 4).toString()).toBe('PNG')
      const foto = await fetch(`${base}/api/w/${ws}/machines/${id}/screen/${seiva.id}/photo`, {
        headers: { cookie },
      })
      expect(foto.headers.get('content-type')).toBe('image/png')
      // quem assume a tela recebe o RFB do VNC pela central
      const v = new WebSocket(
        `${base.replace('http', 'ws')}/api/w/${ws}/machines/${id}/screen/${seiva.id}?modo=assumir`,
        {
          headers: { cookie },
        } as never,
      )
      v.binaryType = 'arraybuffer'
      const primeiro = await new Promise<string>((ok, falha) => {
        v.onmessage = (e) => ok(Buffer.from(e.data as ArrayBuffer).toString())
        v.onerror = () => falha(new Error('ws'))
        setTimeout(() => falha(new Error('sem resposta')), 8000)
      })
      expect(primeiro).toStartWith('RFB 003.008')
      expect(await ate(() => app.maquinas.assumidaPor(id, seiva.id) !== null)).toBe(true)
      v.close()
      expect(await ate(() => app.maquinas.assumidaPor(id, seiva.id) === null)).toBe(true)
    },
    30_000,
  )

  test.skipIf(!recursos().tela || !recursos().navegador)(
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
        const id = (await pede('GET', `/api/w/${ws}/machines`)).dados[0].id
        const seiva = (await pede('GET', `/api/w/${ws}`)).dados.agentes[0]
        await app.maquinas.pede(
          id,
          { tipo: 'navegador', agente: seiva.id, url: `http://127.0.0.1:${site.port}/` },
          60_000,
        )
        // o Chrome leva um instante para escrever a porta de depuração
        let lida: Json = null
        await ate(async () => {
          lida = await app.maquinas
            .pede(id, { tipo: 'pagina', agente: seiva.id, acao: 'ler' })
            .catch(() => null)
          return Boolean(lida?.pagina?.titulo === 'Busca')
        }, 20_000)
        expect(lida.pagina.texto).toContain('Busca do teste')
        expect(lida.pagina.links.map((l: Json) => l.texto)).toContain('Sobre nós')
        expect(lida.pagina.campos.some((c: Json) => c.nome === 'q')).toBe(true)
        const p: Json = await app.maquinas.pede(id, {
          tipo: 'pagina',
          agente: seiva.id,
          acao: 'preencher',
          alvo: 'Termo',
          texto: 'brotos',
        })
        expect(p.feito).toContain('Preenchi')
        const c: Json = await app.maquinas.pede(id, {
          tipo: 'pagina',
          agente: seiva.id,
          acao: 'clicar',
          alvo: 'buscar agora',
        })
        expect(c.feito).toContain('Buscar agora')
        expect(
          await ate(async () => {
            const r: Json = await app.maquinas
              .pede(id, { tipo: 'pagina', agente: seiva.id, acao: 'ler' })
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
    const id = (await pede('GET', `/api/w/${ws}/machines`)).dados[0].id
    const ag = banco.agents(ws)[0]?.id ?? ''
    // as sessões dos testes de antes terminam de fechar (cada devolução chamaria o aoDevolver)
    expect(await ate(() => !app.maquinas.assumidaPor(id, ag))).toBe(true)
    await Bun.sleep(300)
    const e = banco.createRun({ workspaceId: ws, agenteId: ag, pedido: 'veja o site' })
    const ap = banco.createApproval({
      workspaceId: ws,
      execucaoId: e.id,
      agenteId: ag,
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
      `${base.replace('http', 'ws')}/api/w/${ws}/machines/${id}/screen/${ag}?modo=assumir`,
      {
        headers: { cookie },
      } as never,
    )
    await new Promise<void>((ok, falha) => {
      v.onopen = () => ok()
      v.onerror = () => falha(new Error('ws'))
    })
    await Bun.sleep(100)
    v.close()
    expect(await ate(() => banco.approval(ap.id)?.estado === 'approved')).toBe(true)
    expect(banco.approval(ap.id)?.resposta).toBe('feito')
  })

  test('taking over the screen: only whoever looks after the agent or manages machines; watching, any member (ADR 0059)', async () => {
    const id = (await pede('GET', `/api/w/${ws}/machines`)).dados[0].id
    const ag = banco.agents(ws)[0]?.id ?? ''
    const bia = banco.createPerson('bia-maq@ex.com', 'Bia', await hashPassword('12345678'))
    banco.addMember(ws, bia.id, 'member')
    const entrou = await fetch(`${base}/api/account/sign-in`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'bia-maq@ex.com', senha: '12345678' }),
    })
    const daBia = entrou.headers.get('set-cookie')?.split(';')[0] ?? ''
    expect(daBia).toBeTruthy()
    const tenta = (modo: string) =>
      new Promise<boolean>((ok) => {
        const v = new WebSocket(
          `${base.replace('http', 'ws')}/api/w/${ws}/machines/${id}/screen/${ag}?modo=${modo}`,
          {
            headers: { cookie: daBia },
          } as never,
        )
        v.onopen = () => {
          v.close()
          ok(true)
        }
        v.onerror = () => ok(false)
      })
    expect(await tenta('ver')).toBe(true)
    expect(await tenta('assumir')).toBe(false)
  })

  test('team machine: only this workspace; deleted, the agents keep only the folder (ADR 0059)', async () => {
    const id = (await pede('GET', `/api/w/${ws}/machines`)).dados[0].id
    const outro = banco.createWorkspace('Outro', banco.createPerson('zeca@ex.com', 'Zeca', 'x').id)
    const alheia = banco.createMachine({ workspaceId: outro.id, nome: 'Dele', tipo: 'server' }, 'hx')
    expect((await pede('PATCH', `/api/w/${ws}`, { ajustes: { maquinaPadraoId: alheia.id } })).status).toBe(
      404,
    )
    const r = await pede('PATCH', `/api/w/${ws}`, { ajustes: { maquinaPadraoId: id } })
    expect(r.status).toBe(200)
    expect(banco.workspace(ws)?.ajustes.maquinaPadraoId).toBe(id)
  })

  test('removing the machine disconnects it and frees the agents', async () => {
    const id = (await pede('GET', `/api/w/${ws}/machines`)).dados[0].id
    expect((await pede('DELETE', `/api/w/${ws}/machines/${id}`)).status).toBe(200)
    expect(await ate(() => !app.maquinas.ligada(id))).toBe(true)
    expect(banco.agents(ws).every((a) => a.maquinaId === null)).toBe(true)
    expect(banco.workspace(ws)?.ajustes.maquinaPadraoId).toBeNull()
  })
})
