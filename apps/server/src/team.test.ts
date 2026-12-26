import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { AttachmentTable } from '@broto/db/skillAttachments'
import { ALL_DEFAULT_PERMISSIONS, DEFAULT_LIMITS } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-equipe-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof createApp>
const database = new Db()

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('z'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const browser = () => {
  let cookie = ''
  return async (
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; dados: Json; hidden: string | null }> => {
    const r = await app.app.request(path, {
      method: method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const type = r.headers.get('content-type') ?? ''
    return {
      status: r.status,
      dados: type.includes('json') ? await r.json() : await r.text(),
      hidden: r.headers.get('x-broto-hidden'),
    }
  }
}

const owner = browser()
const caio = browser()
let ws = ''
let caioId = ''
let seiva: Json
let bia: Json
let teo: Json

describe('team and governance', () => {
  test('team with one owner, one member and three agents', async () => {
    const r = await owner('POST', '/api/account/signup', {
      nome: 'Rita',
      email: 'rita@eq.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const cv = await owner('POST', `/api/w/${ws}/invites`, { email: 'caio@eq.com' })
    const token = cv.dados.link.split('/convite/')[1]
    const c = await caio('POST', '/api/account/signup', {
      nome: 'Caio',
      email: 'caio@eq.com',
      senha: '12345678',
      convite: token,
    })
    caioId = c.dados.pessoa.id
    seiva = (await owner('GET', `/api/w/${ws}`)).dados.agentes[0]
    bia = (await owner('POST', `/api/w/${ws}/agents`, { nome: 'Bia', funcao: 'QA' })).dados.agente
    teo = (await caio('POST', `/api/w/${ws}/agents`, { nome: 'Teo', funcao: 'Dev' })).dados.agente
    expect(teo.responsavelId).toBe(caioId)
    expect(teo.criadoPor).toBe(caioId)
    const panel = (await caio('GET', `/api/w/${ws}`)).dados
    expect(panel.permissoes).toContain('agentes.criar')
    expect(panel.permissoes).not.toContain('equipe.organizar')
  })

  test('departments: member does not create; supervisor makes the department answer to them; deleting frees the agents', async () => {
    expect((await caio('POST', `/api/w/${ws}/departments`, { nome: 'Tecnologia' })).status).toBe(403)
    const s = await owner('POST', `/api/w/${ws}/departments`, {
      nome: 'Tecnologia',
      agentes: [bia.id, teo.id],
    })
    expect(s.status).toBe(201)
    expect(s.dados.responsavelId).not.toBeNull()
    expect((await owner('POST', `/api/w/${ws}/departments`, { nome: 'tecnologia' })).status).toBe(409)
    const sup = await owner('PATCH', `/api/w/${ws}/departments/${s.dados.id}`, {
      supervisorId: bia.id,
      substitutoId: caioId,
    })
    expect(sup.dados.supervisorId).toBe(bia.id)
    const agents = (await owner('GET', `/api/w/${ws}/agents`)).dados
    expect(agents.find((a: Json) => a.id === teo.id).respondeA).toBe(bia.id)
    expect(agents.find((a: Json) => a.id === bia.id).respondeA).toBeNull()
    // substituto do setor pode mudar o setor dele
    expect((await caio('PATCH', `/api/w/${ws}/departments/${s.dados.id}`, { cor: 'vert' })).status).toBe(200)
    // tirar o supervisor solta quem respondia a ele
    await owner('PATCH', `/api/w/${ws}/departments/${s.dados.id}`, { supervisorId: null })
    const after = (await owner('GET', `/api/w/${ws}/agents`)).dados
    expect(after.find((a: Json) => a.id === teo.id).respondeA).toBeNull()
    expect((await owner('DELETE', `/api/w/${ws}/departments/${s.dados.id}`)).status).toBe(200)
    expect((await owner('GET', `/api/w/${ws}/agents`)).dados.every((a: Json) => a.setorId === null)).toBe(
      true,
    )
  })

  test('who answers to does not close a cycle', async () => {
    expect((await owner('PATCH', `/api/w/${ws}/agents/${bia.id}`, { respondeA: seiva.id })).status).toBe(200)
    expect((await owner('PATCH', `/api/w/${ws}/agents/${seiva.id}`, { respondeA: bia.id })).status).toBe(409)
    expect((await owner('PATCH', `/api/w/${ws}/agents/${seiva.id}`, { respondeA: seiva.id })).status).toBe(
      409,
    )
  })

  test('in batch: changes what it can and returns who stayed as they were', async () => {
    const s = (await owner('POST', `/api/w/${ws}/departments`, { nome: 'Vendas' })).dados
    const r = await caio('POST', `/api/w/${ws}/agents/batch`, {
      itens: [
        { id: teo.id, setorId: s.id },
        { id: bia.id, setorId: s.id },
      ],
    })
    expect(r.dados.feitos.map((a: Json) => a.nome)).toEqual(['Teo'])
    expect(r.dados.recusados.map((a: Json) => a.nome)).toEqual(['Bia'])
    // membro não edita o agente dos outros
    expect((await caio('PATCH', `/api/w/${ws}/agents/${bia.id}`, { funcao: 'x' })).status).toBe(403)
  })

  test('team roles add up permissions; nobody gives what they do not have', async () => {
    const ct = await owner('POST', `/api/w/${ws}/roles`, {
      nome: 'Leader',
      permissoes: ['equipe.organizar', 'agentes.aprovar'],
    })
    expect(ct.status).toBe(201)
    expect((await owner('POST', `/api/w/${ws}/roles`, { nome: 'admin' })).status).toBe(409)
    expect((await caio('POST', `/api/w/${ws}/roles`, { nome: 'X' })).status).toBe(403)
    await owner('PATCH', `/api/w/${ws}/members/${caioId}`, { cargos: [ct.dados.id] })
    const panel = (await caio('GET', `/api/w/${ws}`)).dados
    expect(panel.permissoes).toContain('equipe.organizar')
    expect((await caio('POST', `/api/w/${ws}/departments`, { nome: 'Suporte' })).status).toBe(201)
    // tirar "Todos criam agentes" vale na hora
    await owner('PATCH', `/api/w/${ws}`, {
      ajustes: { permissoesTodos: ['conversas.enviar', 'agentes.conversar'] },
    })
    expect((await caio('POST', `/api/w/${ws}/agents`, { nome: 'Zeca' })).status).toBe(403)
    await owner('DELETE', `/api/w/${ws}/roles/${ct.dados.id}`)
    expect((await caio('GET', `/api/w/${ws}`)).dados.permissoes).not.toContain('equipe.organizar')
    await owner('PATCH', `/api/w/${ws}`, { ajustes: { permissoesTodos: ALL_DEFAULT_PERMISSIONS } })
  })

  test('channel exceptions: deny messages and call agents', async () => {
    const general = (await owner('POST', `/api/w/${ws}/conversations`, { nome: 'sala' })).dados
    const neg = await owner('PATCH', `/api/w/${ws}/conversations/${general.id}`, {
      permissoes: [{ alvo: `pessoa:${caioId}`, chamar: 'negar' }],
    })
    expect(neg.status).toBe(200)
    expect(
      (await caio('POST', `/api/w/${ws}/conversations/${general.id}/messages`, { texto: 'oi' })).status,
    ).toBe(201)
    expect(
      (await caio('POST', `/api/w/${ws}/conversations/${general.id}/messages`, { texto: '@Bia oi' })).status,
    ).toBe(403)
    await owner('PATCH', `/api/w/${ws}/conversations/${general.id}`, {
      permissoes: [{ alvo: 'todos', enviar: 'negar' }],
    })
    expect(
      (await caio('POST', `/api/w/${ws}/conversations/${general.id}/messages`, { texto: 'oi' })).status,
    ).toBe(403)
    // membro não mexe nas permissões do canal
    expect((await caio('PATCH', `/api/w/${ws}/conversations/${general.id}`, { permissoes: [] })).status).toBe(
      403,
    )
    await owner('PATCH', `/api/w/${ws}/conversations/${general.id}`, { permissoes: [] })
  })

  test('who talks to the agent', async () => {
    await owner('PATCH', `/api/w/${ws}/agents/${bia.id}`, {
      quemFala: { todos: false, cargos: [], pessoas: [] },
    })
    expect((await caio('POST', `/api/w/${ws}/agents/${bia.id}/conversation`)).status).toBe(403)
    await owner('PATCH', `/api/w/${ws}/agents/${bia.id}`, {
      quemFala: { todos: false, cargos: [], pessoas: [caioId] },
    })
    expect((await caio('POST', `/api/w/${ws}/agents/${bia.id}/conversation`)).status).toBe(200)
  })

  test('a compound name calls the whole agent and keeps its permissions', async () => {
    const nina = (await owner('POST', `/api/w/${ws}/agents`, { nome: 'Teste Nina', funcao: 'QA' })).dados
      .agente
    await owner('POST', `/api/w/${ws}/agents`, { nome: 'Teste', funcao: 'QA' })
    const room = (await owner('POST', `/api/w/${ws}/conversations`, { nome: 'compound' })).dados
    const say = (text: string) =>
      caio('POST', `/api/w/${ws}/conversations/${room.id}/messages`, { texto: text })
    const added = () =>
      database
        .participants(room.id)
        .filter((p) => p.tipo === 'agent')
        .map((p) => p.id)
    await owner('PATCH', `/api/w/${ws}/agents/${nina.id}`, {
      quemFala: { todos: false, cargos: [], pessoas: [] },
    })
    const before = added()
    expect((await say('@Teste Nina can you look?')).status).toBe(403)
    expect(added()).toEqual(before)
    await owner('PATCH', `/api/w/${ws}/agents/${nina.id}`, {
      quemFala: { todos: false, cargos: [], pessoas: [caioId] },
    })
    expect((await say('@teste nina can you look?')).status).toBe(201)
    expect(added().filter((id) => !before.includes(id))).toEqual([nina.id])
  })

  test('without @, an agent only wakes for whoever can talk to it and call it there', async () => {
    const lis = (await owner('POST', `/api/w/${ws}/agents`, { nome: 'Lis', funcao: 'QA' })).dados.agente
    const room = (await owner('POST', `/api/w/${ws}/conversations`, { nome: 'unmarked' })).dados
    database.addParticipant(room.id, { tipo: 'agent', id: lis.id })
    const patchRoom = (body: unknown) => owner('PATCH', `/api/w/${ws}/conversations/${room.id}`, body)
    const speakers = (todos: boolean) =>
      owner('PATCH', `/api/w/${ws}/agents/${lis.id}`, { quemFala: { todos, cargos: [], pessoas: [] } })
    const woken: string[] = []
    const receive = app.motor.receive
    app.motor.receive = (d) => {
      woken.push(d.agenteId)
      return receive.call(app.motor, d)
    }
    const wokenBy = async (texto: string) => {
      woken.length = 0
      const r = await caio('POST', `/api/w/${ws}/conversations/${room.id}/messages`, { texto })
      expect(r.status).toBe(201)
      return [...woken]
    }
    try {
      await speakers(false)
      expect(await wokenBy('Lis, can you look?')).toEqual([])
      expect(await wokenBy('can anyone look?')).toEqual([])
      await patchRoom({ respostas: { [lis.id]: 'sempre' } })
      expect(await wokenBy('still there?')).toEqual([])

      await speakers(true)
      expect(await wokenBy('Lis, can you look?')).toEqual([lis.id])
      await patchRoom({ permissoes: [{ alvo: `pessoa:${caioId}`, chamar: 'negar' }] })
      expect(await wokenBy('Lis, can you look?')).toEqual([])
      expect(await wokenBy('still there?')).toEqual([])
    } finally {
      app.motor.receive = receive
    }
  })

  test('per-person limit for new work and warns', () => {
    const w = database.workspace(ws)
    if (!w) throw new Error('sem workspace')
    const expensive = database.createAgent(ws, {
      nome: 'Caro',
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'anthropic',
      modelo: 'claude-opus-5-5',
      responsavelId: caioId,
    })
    const e = database.createRun({ workspaceId: ws, agenteId: expensive.id, pedido: 'x' })
    expect(e.pessoaId).toBe(caioId)
    database.updateRun(e.id, { estado: 'ready', tokens: { entrada: 1_000_000, saida: 0 } })
    expect(app.motor.personSpent(w, caioId)).toBeCloseTo(4)
    database.updateWorkspace(ws, { ajustes: { limites: { ...DEFAULT_LIMITS, padrao: 3 } } })
    const w2 = database.workspace(ws)
    if (!w2) throw new Error('sem workspace')
    expect(app.motor.block(expensive, w2, caioId)).toContain('limite')
    // dono não tem limite; só avisar não para
    expect(
      app.motor.block(expensive, w2, database.members(ws).find((m) => m.cargo === 'owner')?.id ?? null),
    ).toBeNull()
    database.updateWorkspace(ws, {
      ajustes: { limites: { ...DEFAULT_LIMITS, padrao: 3, noLimite: 'avisar' } },
    })
    expect(app.motor.block(expensive, database.workspace(ws) as never, caioId)).toBeNull()
    expect(database.events(ws, 50, { tipo: 'limite.pessoa' }).length).toBeGreaterThan(0)
  })

  test('usage per person: member sees only their own line; owner sees all', async () => {
    const my = (await caio('GET', `/api/w/${ws}/team/usage`)).dados
    expect(my.todos).toBe(false)
    expect(my.pessoas.map((p: Json) => p.pessoaId)).toEqual([caioId])
    expect(my.pessoas[0].gasto).toBeCloseTo(4)
    expect(my.pessoas[0].limite).toBe(3)
    const everything = (await owner('GET', `/api/w/${ws}/team/usage`)).dados
    expect(everything.pessoas.length).toBe(2)
    expect((await caio('GET', `/api/w/${ws}/usage`)).status).toBe(403)
    expect((await caio('GET', `/api/w/${ws}/audit`)).status).toBe(403)
  })

  test('map: move an agent between channels', async () => {
    const panel = (await owner('GET', `/api/w/${ws}`)).dados
    const general = panel.conversas.find((c: Json) => c.tipo === 'channel')
    const fresh = (await owner('POST', `/api/w/${ws}/conversations`, { nome: 'pr-review' })).dados
    await owner('POST', `/api/w/${ws}/team/map/move`, { agenteId: bia.id, de: null, para: general.id })
    await owner('POST', `/api/w/${ws}/team/map/move`, { agenteId: bia.id, de: general.id, para: fresh.id })
    const map = (await owner('GET', `/api/w/${ws}/team/map`)).dados
    expect(map.canais.find((c: Json) => c.id === fresh.id).agentes).toContain(bia.id)
    expect(map.canais.find((c: Json) => c.id === general.id).agentes).not.toContain(bia.id)
    // membro não mexe no agente dos outros
    const r = await caio('POST', `/api/w/${ws}/team/map/move`, {
      agenteId: bia.id,
      de: null,
      para: general.id,
    })
    expect(r.status).toBe(403)
  })
})

describe('taking the team out', () => {
  test('keys written in agents, skills, channels, routines and memories leave as [oculto]', async () => {
    const lia = browser()
    const signup = await lia('POST', '/api/account/signup', {
      nome: 'Lia',
      email: 'lia@eq.com',
      senha: '12345678',
    })
    const team = signup.dados.workspaces[0].id
    const before = await lia('GET', `/api/w/${team}/team/export`)
    const leader = before.dados.agentes[0].chave
    const key = (n: number) => `token=example${n}value`
    database.updateAgent(leader, { instrucoes: `Use ${key(1)}` })
    const skill = database.createSkill({
      workspaceId: team,
      agenteId: leader,
      nome: 'deploy',
      titulo: 'Deploy',
      descricao: `Ship with ${key(2)}`,
      instrucao: `Run with ${key(3)}`,
    })
    new AttachmentTable(database).swap(skill.id, [{ caminho: 'scripts/up.sh', conteudo: `echo ${key(4)}` }])
    database.createConversation(team, 'channel', 'ops', [], { descricao: `Ops ${key(5)}` })
    database.createRoutine({
      workspaceId: team,
      agenteId: leader,
      nome: 'Daily',
      instrucao: `Call with ${key(6)}`,
      quando: '0 9 * * *',
      conversaId: null,
    })
    database.createMemory({
      workspaceId: team,
      agenteId: leader,
      texto: `The key is ${key(7)}`,
      origem: 'person',
    })

    const r = await lia('GET', `/api/w/${team}/team/export`)
    const file = JSON.stringify(r.dados)
    expect(file).not.toMatch(/example\d+value/)
    expect(file.match(/token=\[oculto\]/g)).toHaveLength(7)
    expect(r.hidden).toBe('5')
  })

  test('a skill script that reads its key from the environment leaves as written', async () => {
    const rui = browser()
    const signup = await rui('POST', '/api/account/signup', {
      nome: 'Rui',
      email: 'rui@eq.com',
      senha: '12345678',
    })
    const team = signup.dados.workspaces[0].id
    const script = [
      'const token = process.env.API_TOKEN',
      'password = os.environ["DB_PASSWORD"]',
      'api_key = os.getenv("API_KEY")',
      'SECRET="$APP_SECRET"',
      'token: ${TOKEN}',
    ].join('\n')
    const skill = database.createSkill({
      workspaceId: team,
      nome: 'env',
      titulo: 'Env',
      instrucao: 'Run the script',
    })
    new AttachmentTable(database).swap(skill.id, [{ caminho: 'scripts/env.sh', conteudo: script }])
    const r = await rui('GET', `/api/w/${team}/team/export`)
    expect(r.dados.habilidades[0].anexos[0].conteudo).toBe(script)
    expect(r.hidden).toBe('0')
  })

  test('a value written next to an environment variable in a skill file is hidden', async () => {
    const eva = browser()
    const signup = await eva('POST', '/api/account/signup', {
      nome: 'Eva',
      email: 'eva@eq.com',
      senha: '12345678',
    })
    const team = signup.dados.workspaces[0].id
    const lines = [
      'password=${DB_PASSWORD:-example1value}',
      'password: $VAR-example2value',
      'password=$A/example3value',
      'password=$PASS.example4value',
      'password=$X:example5value',
      'password="$VAR-example6value"',
    ]
    const skill = database.createSkill({
      workspaceId: team,
      nome: 'fallback',
      titulo: 'Fallback',
      instrucao: 'Run the script',
    })
    new AttachmentTable(database).swap(skill.id, [
      { caminho: 'scripts/fallback.sh', conteudo: lines.join('\n') },
    ])
    const r = await eva('GET', `/api/w/${team}/team/export`)
    expect(r.dados.habilidades[0].anexos[0].conteudo).not.toMatch(/example\d+value/)
    expect(r.hidden).toBe('1')
  })

  test('nothing hidden is reported as zero', async () => {
    const nina = browser()
    const signup = await nina('POST', '/api/account/signup', {
      nome: 'Nina',
      email: 'nina@eq.com',
      senha: '12345678',
    })
    const out = await nina('GET', `/api/w/${signup.dados.workspaces[0].id}/team/export`)
    expect(out.status).toBe(200)
    expect(out.hidden).toBe('0')
  })
})
