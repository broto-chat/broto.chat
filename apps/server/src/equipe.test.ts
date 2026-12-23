import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { LIMITES_PADRAO, PERMISSOES_TODOS_PADRAO } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = pastaTemporaria('broto-equipe-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof criaApp>
const banco = new Banco()

beforeAll(async () => {
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('z'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const navegador = () => {
  let cookie = ''
  return async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
  ): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const tipo = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: tipo.includes('json') ? await r.json() : await r.text() }
  }
}

const dona = navegador()
const caio = navegador()
let ws = ''
let caioId = ''
let seiva: Json
let bia: Json
let teo: Json

describe('team and governance', () => {
  test('team with one owner, one member and three agents', async () => {
    const r = await dona('POST', '/api/account/signup', {
      nome: 'Rita',
      email: 'rita@eq.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const cv = await dona('POST', `/api/w/${ws}/invites`, { email: 'caio@eq.com' })
    const token = cv.dados.link.split('/convite/')[1]
    const c = await caio('POST', '/api/account/signup', {
      nome: 'Caio',
      email: 'caio@eq.com',
      senha: '12345678',
      convite: token,
    })
    caioId = c.dados.pessoa.id
    seiva = (await dona('GET', `/api/w/${ws}`)).dados.agentes[0]
    bia = (await dona('POST', `/api/w/${ws}/agents`, { nome: 'Bia', funcao: 'QA' })).dados.agente
    teo = (await caio('POST', `/api/w/${ws}/agents`, { nome: 'Teo', funcao: 'Dev' })).dados.agente
    expect(teo.responsavelId).toBe(caioId)
    expect(teo.criadoPor).toBe(caioId)
    const painel = (await caio('GET', `/api/w/${ws}`)).dados
    expect(painel.permissoes).toContain('agentes.criar')
    expect(painel.permissoes).not.toContain('equipe.organizar')
  })

  test('departments: member does not create; supervisor makes the department answer to them; deleting frees the agents', async () => {
    expect((await caio('POST', `/api/w/${ws}/departments`, { nome: 'Tecnologia' })).status).toBe(403)
    const s = await dona('POST', `/api/w/${ws}/departments`, {
      nome: 'Tecnologia',
      agentes: [bia.id, teo.id],
    })
    expect(s.status).toBe(201)
    expect(s.dados.responsavelId).not.toBeNull()
    expect((await dona('POST', `/api/w/${ws}/departments`, { nome: 'tecnologia' })).status).toBe(409)
    const sup = await dona('PATCH', `/api/w/${ws}/departments/${s.dados.id}`, {
      supervisorId: bia.id,
      substitutoId: caioId,
    })
    expect(sup.dados.supervisorId).toBe(bia.id)
    const agentes = (await dona('GET', `/api/w/${ws}/agents`)).dados
    expect(agentes.find((a: Json) => a.id === teo.id).respondeA).toBe(bia.id)
    expect(agentes.find((a: Json) => a.id === bia.id).respondeA).toBeNull()
    // substituto do setor pode mudar o setor dele
    expect((await caio('PATCH', `/api/w/${ws}/departments/${s.dados.id}`, { cor: 'vert' })).status).toBe(200)
    // tirar o supervisor solta quem respondia a ele
    await dona('PATCH', `/api/w/${ws}/departments/${s.dados.id}`, { supervisorId: null })
    const depois = (await dona('GET', `/api/w/${ws}/agents`)).dados
    expect(depois.find((a: Json) => a.id === teo.id).respondeA).toBeNull()
    expect((await dona('DELETE', `/api/w/${ws}/departments/${s.dados.id}`)).status).toBe(200)
    expect((await dona('GET', `/api/w/${ws}/agents`)).dados.every((a: Json) => a.setorId === null)).toBe(true)
  })

  test('who answers to does not close a cycle', async () => {
    expect((await dona('PATCH', `/api/w/${ws}/agents/${bia.id}`, { respondeA: seiva.id })).status).toBe(200)
    expect((await dona('PATCH', `/api/w/${ws}/agents/${seiva.id}`, { respondeA: bia.id })).status).toBe(409)
    expect((await dona('PATCH', `/api/w/${ws}/agents/${seiva.id}`, { respondeA: seiva.id })).status).toBe(409)
  })

  test('in batch: changes what it can and returns who stayed as they were', async () => {
    const s = (await dona('POST', `/api/w/${ws}/departments`, { nome: 'Vendas' })).dados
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
    const ct = await dona('POST', `/api/w/${ws}/roles`, {
      nome: 'Leader',
      permissoes: ['equipe.organizar', 'agentes.aprovar'],
    })
    expect(ct.status).toBe(201)
    expect((await dona('POST', `/api/w/${ws}/roles`, { nome: 'admin' })).status).toBe(409)
    expect((await caio('POST', `/api/w/${ws}/roles`, { nome: 'X' })).status).toBe(403)
    await dona('PATCH', `/api/w/${ws}/members/${caioId}`, { cargos: [ct.dados.id] })
    const painel = (await caio('GET', `/api/w/${ws}`)).dados
    expect(painel.permissoes).toContain('equipe.organizar')
    expect((await caio('POST', `/api/w/${ws}/departments`, { nome: 'Suporte' })).status).toBe(201)
    // tirar "Todos criam agentes" vale na hora
    await dona('PATCH', `/api/w/${ws}`, {
      ajustes: { permissoesTodos: ['conversas.enviar', 'agentes.conversar'] },
    })
    expect((await caio('POST', `/api/w/${ws}/agents`, { nome: 'Zeca' })).status).toBe(403)
    await dona('DELETE', `/api/w/${ws}/roles/${ct.dados.id}`)
    expect((await caio('GET', `/api/w/${ws}`)).dados.permissoes).not.toContain('equipe.organizar')
    await dona('PATCH', `/api/w/${ws}`, { ajustes: { permissoesTodos: PERMISSOES_TODOS_PADRAO } })
  })

  test('channel exceptions: deny messages and call agents', async () => {
    const geral = (await dona('POST', `/api/w/${ws}/conversations`, { nome: 'sala' })).dados
    const neg = await dona('PATCH', `/api/w/${ws}/conversations/${geral.id}`, {
      permissoes: [{ alvo: `pessoa:${caioId}`, chamar: 'negar' }],
    })
    expect(neg.status).toBe(200)
    expect(
      (await caio('POST', `/api/w/${ws}/conversations/${geral.id}/messages`, { texto: 'oi' })).status,
    ).toBe(201)
    expect(
      (await caio('POST', `/api/w/${ws}/conversations/${geral.id}/messages`, { texto: '@Bia oi' })).status,
    ).toBe(403)
    await dona('PATCH', `/api/w/${ws}/conversations/${geral.id}`, {
      permissoes: [{ alvo: 'todos', enviar: 'negar' }],
    })
    expect(
      (await caio('POST', `/api/w/${ws}/conversations/${geral.id}/messages`, { texto: 'oi' })).status,
    ).toBe(403)
    // membro não mexe nas permissões do canal
    expect((await caio('PATCH', `/api/w/${ws}/conversations/${geral.id}`, { permissoes: [] })).status).toBe(
      403,
    )
    await dona('PATCH', `/api/w/${ws}/conversations/${geral.id}`, { permissoes: [] })
  })

  test('who talks to the agent', async () => {
    await dona('PATCH', `/api/w/${ws}/agents/${bia.id}`, {
      quemFala: { todos: false, cargos: [], pessoas: [] },
    })
    expect((await caio('POST', `/api/w/${ws}/agents/${bia.id}/conversation`)).status).toBe(403)
    await dona('PATCH', `/api/w/${ws}/agents/${bia.id}`, {
      quemFala: { todos: false, cargos: [], pessoas: [caioId] },
    })
    expect((await caio('POST', `/api/w/${ws}/agents/${bia.id}/conversation`)).status).toBe(200)
  })

  test('per-person limit for new work and warns', () => {
    const w = banco.workspace(ws)
    if (!w) throw new Error('sem workspace')
    const caro = banco.criaAgente(ws, {
      nome: 'Caro',
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'anthropic',
      modelo: 'claude-opus-5-5',
      responsavelId: caioId,
    })
    const e = banco.criaExecucao({ workspaceId: ws, agenteId: caro.id, pedido: 'x' })
    expect(e.pessoaId).toBe(caioId)
    banco.atualizaExecucao(e.id, { estado: 'ready', tokens: { entrada: 1_000_000, saida: 0 } })
    expect(app.motor.gastoDaPessoa(w, caioId)).toBeCloseTo(4)
    banco.atualizaWorkspace(ws, { ajustes: { limites: { ...LIMITES_PADRAO, padrao: 3 } } })
    const w2 = banco.workspace(ws)
    if (!w2) throw new Error('sem workspace')
    expect(app.motor.bloqueio(caro, w2, caioId)).toContain('limite')
    // dono não tem limite; só avisar não para
    expect(
      app.motor.bloqueio(caro, w2, banco.membros(ws).find((m) => m.cargo === 'owner')?.id ?? null),
    ).toBeNull()
    banco.atualizaWorkspace(ws, {
      ajustes: { limites: { ...LIMITES_PADRAO, padrao: 3, noLimite: 'avisar' } },
    })
    expect(app.motor.bloqueio(caro, banco.workspace(ws) as never, caioId)).toBeNull()
    expect(banco.eventos(ws, 50, { tipo: 'limite.pessoa' }).length).toBeGreaterThan(0)
  })

  test('usage per person: member sees only their own line; owner sees all', async () => {
    const meu = (await caio('GET', `/api/w/${ws}/team/usage`)).dados
    expect(meu.todos).toBe(false)
    expect(meu.pessoas.map((p: Json) => p.pessoaId)).toEqual([caioId])
    expect(meu.pessoas[0].gasto).toBeCloseTo(4)
    expect(meu.pessoas[0].limite).toBe(3)
    const tudo = (await dona('GET', `/api/w/${ws}/team/usage`)).dados
    expect(tudo.pessoas.length).toBe(2)
    expect((await caio('GET', `/api/w/${ws}/usage`)).status).toBe(403)
    expect((await caio('GET', `/api/w/${ws}/audit`)).status).toBe(403)
  })

  test('map: move an agent between channels', async () => {
    const painel = (await dona('GET', `/api/w/${ws}`)).dados
    const geral = painel.conversas.find((c: Json) => c.tipo === 'channel')
    const novo = (await dona('POST', `/api/w/${ws}/conversations`, { nome: 'pr-review' })).dados
    await dona('POST', `/api/w/${ws}/team/map/move`, { agenteId: bia.id, de: null, para: geral.id })
    await dona('POST', `/api/w/${ws}/team/map/move`, { agenteId: bia.id, de: geral.id, para: novo.id })
    const mapa = (await dona('GET', `/api/w/${ws}/team/map`)).dados
    expect(mapa.canais.find((c: Json) => c.id === novo.id).agentes).toContain(bia.id)
    expect(mapa.canais.find((c: Json) => c.id === geral.id).agentes).not.toContain(bia.id)
    // membro não mexe no agente dos outros
    const r = await caio('POST', `/api/w/${ws}/team/map/move`, {
      agenteId: bia.id,
      de: null,
      para: geral.id,
    })
    expect(r.status).toBe(403)
  })
})
