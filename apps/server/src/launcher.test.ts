import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste
type Json = any
const dir = temporaryFolder('broto-inic-')
const database = new Db()
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''
let agentId = ''
let personId = ''

const call = async (path: string) => {
  const r = await app.app.request(path, { headers: { cookie } })
  return { r, json: (await r.json()) as Json }
}
const event = (type: string, actorType: 'person' | 'agent' | 'system', actorId: string | null, data = {}) =>
  database.register({
    workspaceId: ws,
    tipo: type,
    atorTipo: actorType,
    atorId: actorId,
    resumo: type,
    dados: data,
  })

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', PUBLIC_URL: 'http://broto.test' })
  app = createApp({ config: cfg, db: database, cifra: await createCipher('z'.repeat(32)) })
  const r = await app.app.request('/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Rita', email: 'rita@acme.com', senha: '12345678' }),
  })
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  const body = (await r.json()) as Json
  ws = body.workspaces[0].id
  personId = database.members(ws)[0]?.id as string
  agentId = database.agents(ws)[0]?.id as string
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

describe('initiator in the trail (#317)', () => {
  test('the server fills in: person, system, routine, handoff, memory', () => {
    const routine = database.createRoutine({
      workspaceId: ws,
      agenteId: agentId,
      nome: 'r',
      quando: 'todo dia',
      instrucao: 'x',
    })
    const xr = database.createRun({ workspaceId: ws, agenteId: agentId, pedido: 'x', rotinaId: routine.id })
    const xp = database.createRun({ workspaceId: ws, agenteId: agentId, pedido: 'x', pessoaId: personId })
    const xs = database.createRun({ workspaceId: ws, agenteId: agentId, pedido: 'x' })

    expect(event('a.pessoa', 'person', personId)).toMatchObject({
      iniciador: 'person',
      iniciadorId: personId,
    })
    expect(event('a.sistema', 'system', null)).toMatchObject({ iniciador: 'system', iniciadorId: null })
    expect(event('a.rotina', 'agent', agentId, { execucaoId: xr.id })).toMatchObject({
      iniciador: 'routine',
      iniciadorId: routine.id,
    })
    expect(event('a.conversa', 'agent', agentId, { execucaoId: xp.id })).toMatchObject({
      iniciador: 'person',
      iniciadorId: personId,
    })
    const dl = database.createDelegation({
      workspaceId: ws,
      deAgenteId: agentId,
      paraAgenteId: agentId,
      origemExecucaoId: xs.id,
      chamadaId: 'c',
      conversaId: 'c',
      pedido: 'x',
      contexto: '',
      espera: false,
      profundidade: 1,
      cadeia: [],
      prazoEm: Date.now() + 60000,
    })
    expect(event('delegacao.falhou', 'agent', agentId, { delegacaoId: dl.id })).toMatchObject({
      iniciador: 'handoff',
      iniciadorId: dl.id,
    })
    expect(event('memoria.organizada', 'agent', agentId)).toMatchObject({
      iniciador: 'memory',
      iniciadorId: agentId,
    })
    // sem como saber, nunca afirma "pessoa"
    expect(event('a.solto', 'agent', agentId, { execucaoId: xs.id }).iniciador).toBe('person')
    expect(event('a.solto2', 'agent', agentId).iniciador).toBe('unrecorded')
  })

  test('invented id or from another workspace does not become an initiator', () => {
    const other = database.createWorkspace('Outro', personId)
    const otherAgent = database.agents(other.id)[0]?.id as string
    const otherRoutine = database.createRoutine({
      workspaceId: other.id,
      agenteId: otherAgent ?? agentId,
      nome: 'r',
      quando: 'todo dia',
      instrucao: 'x',
    })
    const otherX = database.createRun({
      workspaceId: other.id,
      agenteId: otherAgent ?? agentId,
      pedido: 'x',
      rotinaId: otherRoutine.id,
    })
    for (const data of [
      { rotinaId: otherRoutine.id },
      { rotinaId: 'inventada' },
      { delegacaoId: 'inventada' },
      { execucaoId: otherX.id },
    ]) {
      const e = event('a.forjado2', 'agent', agentId, data)
      expect(e.iniciador).toBe('unrecorded')
      expect(e.iniciadorId).toBeNull()
    }
  })

  test('the model does not set the initiator: what comes in data is ignored', () => {
    const e = event('a.forjado', 'agent', agentId, { iniciador: 'person', iniciadorId: 'outro' })
    expect(e.iniciador).toBe('unrecorded')
    expect(e.iniciadorId).toBeNull()
  })

  test('filter by initiator and the shortcut "with nobody watching"', async () => {
    const all = await call(`/api/w/${ws}/audit`)
    expect(all.json.length).toBeGreaterThan(5)
    const only = await call(`/api/w/${ws}/audit?iniciador=rotina`)
    expect(only.json.length).toBe(1)
    expect(only.json[0].iniciador).toBe('routine')
    const outside = await call(`/api/w/${ws}/audit?iniciador=unattended`)
    expect(outside.json.map((e: Json) => e.iniciador).sort()).toEqual(['handoff', 'memory', 'routine'])
    const old = await call(`/api/w/${ws}/audit?iniciador=sem_ninguem_olhando`)
    expect(old.json.length).toBe(outside.json.length)
    const two = await call(`/api/w/${ws}/audit?iniciador=person,sistema`)
    expect(two.json.every((e: Json) => ['person', 'system'].includes(e.iniciador))).toBe(true)
    expect((await call(`/api/w/${ws}/audit?iniciador=lixo`)).r.status).toBe(400)
  })

  test('old events stay "not recorded", never "person"', () => {
    database.sql.exec(
      `INSERT INTO events (id, workspace_id, type, actor_type, actor_id, summary, data, created_at)
       VALUES ('velho', '${ws}', 'antigo', 'pessoa', 'p', 'antigo', '{}', 1)`,
    )
    const old = database.events(ws, 1000).find((e) => e.id === 'velho')
    expect(old?.iniciador).toBe('unrecorded')
    expect(old?.iniciadorId).toBeNull()
  })
})
