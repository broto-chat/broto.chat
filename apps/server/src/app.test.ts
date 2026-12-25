import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { config, VERSAO_MINIMA_APP, VERSION } from '@broto/config'
import { Db } from '@broto/db'
import { novoGancho } from '@broto/engine'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-srv-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', CONEXOES_STDIO: 'ligado' })
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''
const database = new Db()

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('x'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const request = async (
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; dados: Json }> => {
  const r = await app.app.request(path, {
    method: method,
    headers: { 'content-type': 'application/json', cookie },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  const type = r.headers.get('content-type') ?? ''
  return { status: r.status, dados: type.includes('json') ? await r.json() : await r.text() }
}

describe('api', () => {
  test('health', async () => {
    const r = await request('GET', '/api/health')
    expect(r.status).toBe(200)
    expect(r.dados.versao).toBe(VERSION)
    expect(r.dados.versaoMinimaApp).toBe(VERSAO_MINIMA_APP)
    expect(typeof r.dados.publico).toBe('string')
    // commit e data do build: null fora de um build empacotado, nunca texto solto
    expect(r.dados.build === null || /^[0-9a-f]{7}$/.test(r.dados.build.commit)).toBe(true)
  })

  test('signup creates a workspace, #general and Seiva', async () => {
    const r = await request('POST', '/api/account/signup', {
      nome: 'Ana Souza',
      email: 'ana@ex.com',
      senha: '12345678',
    })
    expect(r.status).toBe(201)
    ws = r.dados.workspaces[0].id
    const w = await request('GET', `/api/w/${ws}`)
    expect(w.dados.agentes[0].nome).toBe('Seiva')
    expect(w.dados.conversas.map((c: { nome: string }) => c.nome).sort()).toEqual(['Seiva', 'general'])
  })

  test('no session, 401', async () => {
    const saved = cookie
    cookie = ''
    expect((await request('GET', `/api/w/${ws}`)).status).toBe(401)
    cookie = saved
  })

  test('wrong password does not get in', async () => {
    const saved = cookie
    expect(
      (await request('POST', '/api/account/sign-in', { email: 'ana@ex.com', senha: 'errada' })).status,
    ).toBe(401)
    cookie = saved
  })

  test('message in the direct conversation makes the agent reply', async () => {
    const w = await request('GET', `/api/w/${ws}`)
    const dm = w.dados.conversas.find((c: { tipo: string }) => c.tipo === 'direct')
    await request('POST', `/api/w/${ws}/conversations/${dm.id}/messages`, { texto: 'escreva um relatório' })
    await app.motor.idle()
    const ms = (await request('GET', `/api/w/${ws}/conversations/${dm.id}/messages`)).dados
    expect(ms.at(-1).partes.some((p: { tipo: string }) => p.tipo === 'delivery')).toBe(true)
    const deliveries = (await request('GET', `/api/w/${ws}/deliveries`)).dados
    const file = await request('GET', `/api/w/${ws}/deliveries/${deliveries[0].id}/file`)
    expect(file.dados).toContain('Relatorio')
  })

  test('@mention in the channel calls the agent and approval goes on', async () => {
    const w = await request('GET', `/api/w/${ws}`)
    const seiva = w.dados.agentes[0]
    await request('PATCH', `/api/w/${ws}/agents/${seiva.id}`, {
      acessos: { ...seiva.acessos, comandos: 'escrever' },
    })
    const general = w.dados.conversas.find((c: { nome: string }) => c.nome === 'general')
    await request('POST', `/api/w/${ws}/conversations/${general.id}/messages`, {
      texto: '@Seiva rode `echo oi-canal`',
    })
    await app.motor.idle()
    const [approval] = (await request('GET', `/api/w/${ws}/approvals?estado=pendente`)).dados
    expect(approval.ferramenta).toBe('rodar_comando')
    const r = await request('POST', `/api/w/${ws}/approvals/${approval.id}`, {
      decisao: 'approved',
      sempre: true,
    })
    expect(r.status).toBe(200)
    await app.motor.idle()
    const ms = (await request('GET', `/api/w/${ws}/conversations/${general.id}/messages`)).dados
    expect(ms.at(-1).texto).toContain('oi-canal')
    const agent = (await request('GET', `/api/w/${ws}/agents/${seiva.id}`)).dados.agente
    expect(agent.sempreAprovado).toContain('rodar_comando')
  })

  test('the agent asks for a key, the person stores it on the card and it goes on without seeing the value', async () => {
    const w = await request('GET', `/api/w/${ws}`)
    const dm = w.dados.conversas.find((c: { tipo: string }) => c.tipo === 'direct')
    await request('POST', `/api/w/${ws}/conversations/${dm.id}/messages`, {
      texto: 'peça a chave STRIPE_KEY',
    })
    await app.motor.idle()
    const [approval] = (await request('GET', `/api/w/${ws}/approvals?estado=pendente`)).dados
    expect(approval.ferramenta).toBe('cofre_pedir')
    const without = await request('POST', `/api/w/${ws}/approvals/${approval.id}`, { decisao: 'approved' })
    expect(without.status).toBe(400)
    const r = await request('POST', `/api/w/${ws}/approvals/${approval.id}`, {
      decisao: 'approved',
      valor: 'sk_123segredo',
    })
    expect(r.status).toBe(200)
    await app.motor.idle()
    const item = (await request('GET', `/api/w/${ws}/vault`)).dados.find(
      (i: { nome: string }) => i.nome === 'STRIPE_KEY',
    )
    expect(item.agentes).toEqual([w.dados.agentes[0].id])
    const ms = (await request('GET', `/api/w/${ws}/conversations/${dm.id}/messages`)).dados
    expect(ms.at(-1).texto).toContain('STRIPE_KEY')
    expect(JSON.stringify(ms)).not.toContain('sk_123segredo')
  })

  test('task starts and goes to review', async () => {
    const w = await request('GET', `/api/w/${ws}`)
    const t = (
      await request('POST', `/api/w/${ws}/tasks`, {
        titulo: 'Resumo da semana',
        agenteId: w.dados.agentes[0].id,
      })
    ).dados
    await request('POST', `/api/w/${ws}/tasks/${t.id}/start`)
    await app.motor.idle()
    const list = (await request('GET', `/api/w/${ws}/tasks`)).dados
    expect(list.find((x: { id: string }) => x.id === t.id).estado).toBe('review')
  })

  test('routine validates the cron', async () => {
    const w = await request('GET', `/api/w/${ws}`)
    const bad = await request('POST', `/api/w/${ws}/routines`, {
      agenteId: w.dados.agentes[0].id,
      nome: 'x',
      quando: 'toda hora',
      instrucao: 'y',
    })
    expect(bad.status).toBe(400)
    const good = await request('POST', `/api/w/${ws}/routines`, {
      agenteId: w.dados.agentes[0].id,
      nome: 'Resumo',
      quando: '0 9 * * 1-5',
      instrucao: 'Resuma',
    })
    expect(good.dados.descricao).toBe('de segunda a sexta às 09:00')
    const language = (idioma: string) => request('PATCH', '/api/account', { idioma })
    await language('en')
    const inEnglish = await request('GET', `/api/w/${ws}/routines`)
    expect(inEnglish.dados.find((r: { id: string }) => r.id === good.dados.id).descricao).toBe(
      'Monday to Friday at 09:00',
    )
    await language('pt-BR')
  })

  test('secret is stored encrypted in the database', async () => {
    expect(
      (await request('PUT', `/api/w/${ws}/secrets/ANTHROPIC_API_KEY`, { valor: 'sk-teste' })).status,
    ).toBe(200)
    const p = (await request('GET', `/api/w/${ws}/providers`)).dados
    expect(p.segredos.find((s: { nome: string }) => s.nome === 'ANTHROPIC_API_KEY').guardado).toBe(true)
  })

  test('skills: create, call with slash and delete', async () => {
    const list = await request('GET', `/api/w/${ws}/skills`)
    expect(list.dados.map((h: { nome: string }) => h.nome)).toContain('ata')
    const r = await request('POST', `/api/w/${ws}/skills`, {
      nome: 'Resumo Diário!',
      titulo: 'Resumo diário',
      instrucao: 'Three lines.',
    })
    expect(r.status).toBe(201)
    expect(r.dados.nome).toBe('resumo-diario')
    expect(
      (await request('POST', `/api/w/${ws}/skills`, { nome: 'resumo diario', titulo: 'x', instrucao: 'y' }))
        .status,
    ).toBe(409)
    const panel = await request('GET', `/api/w/${ws}`)
    const dm = panel.dados.conversas.find((c: { nome: string }) => c.nome === 'Seiva')
    await request('POST', `/api/w/${ws}/conversations/${dm.id}/messages`, { texto: '/resumo-diario de hoje' })
    await app.motor.idle()
    const ex = await request('GET', `/api/w/${ws}/runs`)
    expect(ex.dados[0].pedido).toContain('Three lines.')
    const ready = await request('GET', `/api/w/${ws}/runs?estados=ready`)
    expect(ready.dados.length).toBeGreaterThan(0)
    expect((await request('GET', `/api/w/${ws}/runs?estados=pronta`)).dados).toEqual(ready.dados)
    expect((await request('GET', `/api/w/${ws}/runs?estados=qualquer`)).dados).toEqual([])
    expect(
      (await request('GET', `/api/w/${ws}/skills`)).dados.find((h: { id: string }) => h.id === r.dados.id)
        .usos,
    ).toBe(1)
    expect((await request('DELETE', `/api/w/${ws}/skills/${r.dados.id}`)).status).toBe(200)
  })

  test('memory: person writes, edits and deletes', async () => {
    const panel = await request('GET', `/api/w/${ws}`)
    const seiva = panel.dados.agentes[0]
    expect(panel.dados.workspace.ajustes.principalId).toBe(seiva.id)
    const m = await request('POST', `/api/w/${ws}/agents/${seiva.id}/memories`, {
      texto: 'Prefere respostas curtas',
    })
    expect(m.status).toBe(201)
    await request('PATCH', `/api/w/${ws}/memories/${m.dados.id}`, { texto: 'Prefere respostas bem curtas' })
    const l = await request('GET', `/api/w/${ws}/agents/${seiva.id}/memories`)
    expect(l.dados.map((x: { texto: string }) => x.texto)).toContain('Prefere respostas bem curtas')
    expect((await request('DELETE', `/api/w/${ws}/memories/${m.dados.id}`)).status).toBe(200)
  })

  test('nonexistent /api is a JSON 404, in the language of the request', async () => {
    const r = await app.app.request('/api/nao-existe')
    expect(r.status).toBe(404)
    expect(((await r.json()) as { erro: string }).erro).toBe('Not found.')
    const pt = await app.app.request('/api/nao-existe', { headers: { 'accept-language': 'pt-BR,pt;q=0.9' } })
    expect(((await pt.json()) as { erro: string }).erro).toBe('Não encontrado.')
  })

  test('routine by webhook fires with the secret from the address', async () => {
    const panel = await request('GET', `/api/w/${ws}`)
    const seiva = panel.dados.agentes[0]
    const r = await request('POST', `/api/w/${ws}/routines`, {
      agenteId: seiva.id,
      nome: 'Novo pedido',
      gatilho: 'webhook',
      instrucao: 'Resuma o pedido recebido',
    })
    expect(r.status).toBe(201)
    expect(r.dados.url).toContain('/api/trigger/')
    expect(r.dados.token).toBeNull()
    expect(r.dados.temEndereco).toBe(true)
    expect(r.dados.descricao).toBe('quando o endereço for chamado')
    expect((await request('POST', '/api/trigger/errado')).status).toBe(404)
    const g = await app.app.request(new URL(r.dados.url).pathname, { method: 'POST', body: 'pedido #42' })
    expect(g.status).toBe(202)
    await app.motor.idle()
    const ex = await request('GET', `/api/w/${ws}/runs`)
    expect(ex.dados[0].pedido).toContain('pedido #42')
  })

  test('new webhook URL invalidates the old one and the list never returns the secret (#1089)', async () => {
    const seiva = (await request('GET', `/api/w/${ws}`)).dados.agentes[0]
    const r = await request('POST', `/api/w/${ws}/routines`, {
      agenteId: seiva.id,
      nome: 'Outro pedido',
      gatilho: 'webhook',
      instrucao: 'Resuma',
    })
    const old = (r.dados.url as string).split('/').pop() as string
    const list = await request('GET', `/api/w/${ws}/routines`)
    expect(JSON.stringify(list.dados)).not.toContain(old)
    const t = await request('POST', `/api/w/${ws}/routines/${r.dados.id}/new-url`)
    expect(t.status).toBe(200)
    expect(t.dados.token).toBeNull()
    expect(t.dados.url).not.toContain(old)
    expect(list.dados.find((x: { id: string }) => x.id === r.dados.id).temEndereco).toBe(true)
    expect((await app.app.request(`/api/trigger/${old}`, { method: 'POST', body: 'x' })).status).toBe(404)
    expect((await app.app.request(new URL(t.dados.url).pathname, { method: 'POST', body: 'x' })).status).toBe(
      202,
    )
    await app.motor.idle()
    const schedule = await request('POST', `/api/w/${ws}/routines`, {
      agenteId: seiva.id,
      nome: 'Diária',
      quando: '0 9 * * *',
      instrucao: 'x',
    })
    expect((await request('POST', `/api/w/${ws}/routines/${schedule.dados.id}/new-url`)).status).toBe(400)
  })

  test('only the trust route marks a routine source as own system, with audit', async () => {
    const seiva = (await request('GET', `/api/w/${ws}`)).dados.agentes[0]
    const made = await request('POST', `/api/w/${ws}/routines`, {
      agenteId: seiva.id,
      nome: 'Deploy',
      gatilho: 'webhook',
      instrucao: 'Resuma',
      trustedSource: true,
    })
    const path = `/api/w/${ws}/routines/${made.dados.id}`
    const read = async () =>
      (await request('GET', `/api/w/${ws}/routines`)).dados.find((x: Json) => x.id === made.dados.id)
    expect((await read()).trustedSource).toBeUndefined()
    await request('PATCH', path, { trustedSource: true })
    expect((await read()).trustedSource).toBeUndefined()
    expect((await request('POST', `${path}/trust`, { trusted: true })).status).toBe(200)
    expect((await read()).trustedSource).toBe(true)
    expect(JSON.stringify((await request('GET', `/api/w/${ws}/audit`)).dados)).toContain('rotina.liberada')
    await request('PATCH', path, { instrucao: 'Outra coisa' })
    expect((await read()).trustedSource).toBeUndefined()
  })

  test('return link of a watch wakes the agent once and then disappears', async () => {
    const seiva = (await request('GET', `/api/w/${ws}`)).dados.agentes[0]
    const g = novoGancho()
    const v = database.createWatcher({
      workspaceId: ws,
      agenteId: seiva.id,
      conversaId: null,
      threadId: null,
      pessoaId: null,
      tipo: 'hook',
      alvo: { repetir: false, chamadas: 0 },
      motivo: 'conferir o deploy',
      proximaEm: Date.now() + 3_600_000,
      expiraEm: Date.now() + 3_600_000,
      tokenHash: g.hash,
    })
    expect((await app.app.request('/api/hook/inventado', { method: 'POST' })).status).toBe(404)
    const r = await app.app.request(`/api/hook/${g.token}`, { method: 'POST', body: 'build 812 verde' })
    expect(r.status).toBe(202)
    expect(database.watcher(v.id)?.estado).toBe('fired')
    await app.motor.idle()
    const ex = await request('GET', `/api/w/${ws}/runs`)
    expect(ex.dados[0].pedido).toContain('build 812 verde')
    expect((await app.app.request(`/api/hook/${g.token}?x=1`)).status).toBe(404)
  })

  test('library pins deliveries and daily usage', async () => {
    const e = await request('GET', `/api/w/${ws}/deliveries`)
    if (e.dados[0]) {
      const f = await request('POST', `/api/w/${ws}/deliveries/${e.dados[0].id}/pin`, { fixada: true })
      expect(f.dados.fixada).toBe(true)
    }
    const u = await request('GET', `/api/w/${ws}/usage/daily?dias=7`)
    expect(Array.isArray(u.dados)).toBe(true)
    expect(u.dados[0]?.dia).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  test('connections: local MCP connects, gives agents access, disconnects and leaves', async () => {
    const server = join(import.meta.dir, '../../../packages/engine/src/test/stdio-server.ts')
    const http = await request('POST', `/api/w/${ws}/connections`, {
      app: 'mcp',
      nome: 'X',
      url: 'http://exemplo.com/mcp',
    })
    expect(http.status).toBe(400)
    const r = await request('POST', `/api/w/${ws}/connections`, {
      app: 'mcp',
      nome: 'Eco local',
      transporte: 'stdio',
      url: process.execPath,
      args: [server],
    })
    expect(r.status).toBe(201)
    expect(r.dados.conexao.estado).toBe('connected')
    expect(r.dados.conexao.slug).toBe('eco_local')
    expect(r.dados.conexao.ferramentas.map((f: { nome: string }) => f.nome)).toEqual(['eco'])
    const id = r.dados.conexao.id
    const panel = await request('GET', `/api/w/${ws}`)
    expect(panel.dados.agentes[0].acessos[`app:${id}`]).toBe('escrever')
    const off = await request('PATCH', `/api/w/${ws}/connections/${id}`, { ligada: false })
    expect(off.dados.estado).toBe('disconnected')
    expect((await request('GET', '/api/oauth/callback?state=nada&code=x')).status).toBe(400)
    expect((await request('DELETE', `/api/w/${ws}/connections/${id}`)).status).toBe(200)
    const after = await request('GET', `/api/w/${ws}`)
    expect(`app:${id}` in after.dados.agentes[0].acessos).toBe(false)
    await app.apps.encerra()
  }, 20_000)

  test('wiki: creates, renames without conflict, pins and deletes', async () => {
    const a = await request('POST', `/api/w/${ws}/wiki`, { titulo: 'Guia de estilo', corpo: '# Oi' })
    expect(a.status).toBe(201)
    expect(a.dados.slug).toBe('guia-de-estilo')
    const b = await request('POST', `/api/w/${ws}/wiki`, { titulo: 'Guia de estilo', corpo: '' })
    expect(b.dados.slug).toBe('guia-de-estilo-2')
    const conflito = await request('PATCH', `/api/w/${ws}/wiki/${b.dados.id}`, { slug: 'guia-de-estilo' })
    expect(conflito.status).toBe(409)
    const pin = await request('PATCH', `/api/w/${ws}/wiki/${b.dados.id}`, { fixada: true })
    expect(pin.dados.fixada).toBe(true)
    const list = (await request('GET', `/api/w/${ws}/wiki`)).dados
    expect(list[0].id).toBe(b.dados.id)
    expect((await request('DELETE', `/api/w/${ws}/wiki/${a.dados.id}`)).status).toBe(200)
    expect((await request('GET', `/api/w/${ws}/wiki/${a.dados.id}`)).status).toBe(404)
  })

  test('inbox: mention and approval show up; seen and archived count', async () => {
    const w = await request('GET', `/api/w/${ws}`)
    const general = w.dados.conversas.find((c: { nome: string }) => c.nome === 'general')
    const seiva = w.dados.agentes[0]
    // uma menção vinda de um agente, como o motor faria
    database.createMessage({
      conversaId: general.id,
      autorTipo: 'agent',
      autorId: seiva.id,
      texto: '@Ana pode olhar?',
    })
    const cx = (await request('GET', `/api/w/${ws}/inbox`)).dados
    const mention = cx.itens.find((i: { tipo: string }) => i.tipo === 'mencao')
    expect(mention?.autor).toBe(seiva.nome)
    expect(cx.vistaEm).toBe(0)
    const seen = (await request('POST', `/api/w/${ws}/inbox/viewed`)).dados
    expect(seen.vistaEm).toBeGreaterThan(0)
    const file = (await request('POST', `/api/w/${ws}/inbox/archive`, { chaves: [mention.chave] })).dados
    expect(file.itens.some((i: { chave: string }) => i.chave === mention.chave)).toBe(false)
  })
})

test('with WEB_DIR, an existing file is served as is and any other route gets the SPA index', async () => {
  const d = temporaryFolder('broto-spa-')
  const web = join(d, 'web')
  mkdirSync(join(web, 'assets'), { recursive: true })
  writeFileSync(join(web, 'index.html'), '<p>index da spa</p>')
  writeFileSync(join(web, 'assets', 'app.js'), 'console.log(1)')
  const a = createApp({
    config: config({ DATA_DIR: d, OLLAMA_URL: 'http://127.0.0.1:1', WEB_DIR: web }),
    db: new Db(),
    cifra: await createCipher('x'.repeat(32)),
  })
  try {
    expect(await (await a.app.request('/assets/app.js')).text()).toBe('console.log(1)')
    for (const route of ['/', '/w/abc/conversa/123', '/configuracoes']) {
      const r = await a.app.request(route)
      expect(r.status).toBe(200)
      expect(await r.text()).toBe('<p>index da spa</p>')
    }
    expect((await a.app.request('/api/nada')).status).toBe(404)
  } finally {
    a.encerra()
    rmSync(d, { recursive: true, force: true })
  }
})
