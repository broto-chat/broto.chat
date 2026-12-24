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
const banco = new Db()
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''
let agenteId = ''
let pessoaId = ''

const chama = async (caminho: string) => {
  const r = await app.app.request(caminho, { headers: { cookie } })
  return { r, json: (await r.json()) as Json }
}
const evento = (tipo: string, atorTipo: 'person' | 'agent' | 'system', atorId: string | null, dados = {}) =>
  banco.register({ workspaceId: ws, tipo, atorTipo, atorId, resumo: tipo, dados })

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', PUBLIC_URL: 'http://broto.test' })
  app = createApp({ config: cfg, db: banco, cifra: await createCipher('z'.repeat(32)) })
  const r = await app.app.request('/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Rita', email: 'rita@acme.com', senha: '12345678' }),
  })
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  const corpo = (await r.json()) as Json
  ws = corpo.workspaces[0].id
  pessoaId = banco.members(ws)[0]?.id as string
  agenteId = banco.agents(ws)[0]?.id as string
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

describe('initiator in the trail (#317)', () => {
  test('the server fills in: person, system, routine, handoff, memory', () => {
    const rotina = banco.createRoutine({
      workspaceId: ws,
      agenteId,
      nome: 'r',
      quando: 'todo dia',
      instrucao: 'x',
    })
    const xr = banco.createRun({ workspaceId: ws, agenteId, pedido: 'x', rotinaId: rotina.id })
    const xp = banco.createRun({ workspaceId: ws, agenteId, pedido: 'x', pessoaId })
    const xs = banco.createRun({ workspaceId: ws, agenteId, pedido: 'x' })

    expect(evento('a.pessoa', 'person', pessoaId)).toMatchObject({
      iniciador: 'person',
      iniciadorId: pessoaId,
    })
    expect(evento('a.sistema', 'system', null)).toMatchObject({ iniciador: 'system', iniciadorId: null })
    expect(evento('a.rotina', 'agent', agenteId, { execucaoId: xr.id })).toMatchObject({
      iniciador: 'routine',
      iniciadorId: rotina.id,
    })
    expect(evento('a.conversa', 'agent', agenteId, { execucaoId: xp.id })).toMatchObject({
      iniciador: 'person',
      iniciadorId: pessoaId,
    })
    const dl = banco.createDelegation({
      workspaceId: ws,
      deAgenteId: agenteId,
      paraAgenteId: agenteId,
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
    expect(evento('delegacao.falhou', 'agent', agenteId, { delegacaoId: dl.id })).toMatchObject({
      iniciador: 'handoff',
      iniciadorId: dl.id,
    })
    expect(evento('memoria.organizada', 'agent', agenteId)).toMatchObject({
      iniciador: 'memory',
      iniciadorId: agenteId,
    })
    // sem como saber, nunca afirma "pessoa"
    expect(evento('a.solto', 'agent', agenteId, { execucaoId: xs.id }).iniciador).toBe('person')
    expect(evento('a.solto2', 'agent', agenteId).iniciador).toBe('unrecorded')
  })

  test('invented id or from another workspace does not become an initiator', () => {
    const outro = banco.createWorkspace('Outro', pessoaId)
    const agenteOutro = banco.agents(outro.id)[0]?.id as string
    const rotinaOutra = banco.createRoutine({
      workspaceId: outro.id,
      agenteId: agenteOutro ?? agenteId,
      nome: 'r',
      quando: 'todo dia',
      instrucao: 'x',
    })
    const xOutra = banco.createRun({
      workspaceId: outro.id,
      agenteId: agenteOutro ?? agenteId,
      pedido: 'x',
      rotinaId: rotinaOutra.id,
    })
    for (const dados of [
      { rotinaId: rotinaOutra.id },
      { rotinaId: 'inventada' },
      { delegacaoId: 'inventada' },
      { execucaoId: xOutra.id },
    ]) {
      const e = evento('a.forjado2', 'agent', agenteId, dados)
      expect(e.iniciador).toBe('unrecorded')
      expect(e.iniciadorId).toBeNull()
    }
  })

  test('the model does not set the initiator: what comes in data is ignored', () => {
    const e = evento('a.forjado', 'agent', agenteId, { iniciador: 'person', iniciadorId: 'outro' })
    expect(e.iniciador).toBe('unrecorded')
    expect(e.iniciadorId).toBeNull()
  })

  test('filter by initiator and the shortcut "with nobody watching"', async () => {
    const todos = await chama(`/api/w/${ws}/audit`)
    expect(todos.json.length).toBeGreaterThan(5)
    const so = await chama(`/api/w/${ws}/audit?iniciador=rotina`)
    expect(so.json.length).toBe(1)
    expect(so.json[0].iniciador).toBe('routine')
    const fora = await chama(`/api/w/${ws}/audit?iniciador=unattended`)
    expect(fora.json.map((e: Json) => e.iniciador).sort()).toEqual(['handoff', 'memory', 'routine'])
    const antigo = await chama(`/api/w/${ws}/audit?iniciador=sem_ninguem_olhando`)
    expect(antigo.json.length).toBe(fora.json.length)
    const dois = await chama(`/api/w/${ws}/audit?iniciador=person,sistema`)
    expect(dois.json.every((e: Json) => ['person', 'system'].includes(e.iniciador))).toBe(true)
    expect((await chama(`/api/w/${ws}/audit?iniciador=lixo`)).r.status).toBe(400)
  })

  test('old events stay "not recorded", never "person"', () => {
    banco.sql.exec(
      `INSERT INTO events (id, workspace_id, type, actor_type, actor_id, summary, data, created_at)
       VALUES ('velho', '${ws}', 'antigo', 'pessoa', 'p', 'antigo', '{}', 1)`,
    )
    const velho = banco.events(ws, 1000).find((e) => e.id === 'velho')
    expect(velho?.iniciador).toBe('unrecorded')
    expect(velho?.iniciadorId).toBeNull()
  })
})
