import { afterAll, expect, test } from 'bun:test'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { HousekeepingTable } from '@broto/db/housekeeping'
import { createApp } from './app'
import { createCipher } from './cipher'

const db = new Db()
const { app, encerra } = createApp({
  config: config({
    DATA_DIR: '/tmp/broto-zeladoria',
    OLLAMA_URL: 'http://127.0.0.1:1',
    CADASTRO_ABERTO: 'true',
  }),
  db,
  cifra: await createCipher('z'.repeat(32)),
})
afterAll(() => encerra())

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any
let cookie = ''
const pede = async (metodo: string, caminho: string, corpo?: unknown) => {
  const r = await app.request(caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', cookie },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  return { status: r.status, dados: (await r.json().catch(() => ({}))) as Json }
}

test('the panel shows open findings, measurements and what housekeeping did; turning off and on brings the housekeeper back', async () => {
  const ws = (
    await pede('POST', '/api/account/signup', { nome: 'Rita', email: 'r@z.com', senha: 'senha-bem-longa-1' })
  ).dados.workspaces[0].id
  const tabela = new HousekeepingTable(db)
  tabela.doOpen({
    workspaceId: ws,
    tipo: 'forgotten_task',
    chave: 'tarefa:x',
    tarefaId: null,
    agenteId: null,
    pasta: null,
    motivo: 'has been in review for 4 days',
  })
  const resolvido = tabela.doOpen({
    workspaceId: ws,
    tipo: 'brain',
    chave: 'cerebro',
    tarefaId: null,
    agenteId: null,
    pasta: null,
    motivo: 'm',
  })
  tabela.change(resolvido.id, { estado: 'resolved' })

  const p = await pede('GET', `/api/w/${ws}/housekeeping`)
  expect(p.status).toBe(200)
  expect(p.dados.ligada).toBe(true)
  expect(p.dados.achados.map((a: Json) => a.motivo)).toEqual(['has been in review for 4 days'])

  const zeca = db.createAgent(ws, {
    nome: 'Zeca',
    funcao: 'Zeladoria',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
  })
  db.updateAgent(zeca.id, { arquivado: true })

  const desligada = await pede('PUT', `/api/w/${ws}/housekeeping`, { ligada: false })
  expect(desligada.dados.ligada).toBe(false)

  const ligada = await pede('PUT', `/api/w/${ws}/housekeeping`, { ligada: true })
  expect(ligada.dados).toMatchObject({ ligada: true, zeladorId: zeca.id })
  expect(db.agent(zeca.id)?.arquivado).toBe(false)
  expect(ligada.dados.feitos.map((f: Json) => f.resumo)).toEqual([
    'Turned on the housekeeping',
    'Turned off the housekeeping',
  ])

  expect((await pede('PUT', `/api/w/${ws}/housekeeping`, { ligada: 'sim' })).status).toBe(400)
})
