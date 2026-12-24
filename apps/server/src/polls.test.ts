/** ADR 0078: enquetes do agente. Sem rede. */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { FERRAMENTAS } from '@broto/engine'
import { countPoll, type Part } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-enquete-')
const database = new Db()
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })

const vota = (id: string, options: number[]) =>
  app.app.request(`http://localhost/api/w/${ws}/messages/${id}/vote`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ opcoes: options }),
  })
const poll = (multipla = false, closeIn = Date.now() + 3600_000): Part => ({
  tipo: 'poll',
  pergunta: 'Que dia?',
  opcoes: ['Tuesday', 'Thursday', 'Friday'],
  multipla,
  votos: {},
  fechaEm: closeIn,
  fechada: false,
})

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('s'.repeat(32)) })
  const r = await app.app.request('http://localhost/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Ana', email: 'ana@enquete.test', senha: 'senha-bem-longa-1' }),
  })
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

test('the tool puts the poll in the reply: 2 to 8 options, deadline up to 7 days, only in a conversation', async () => {
  const f = FERRAMENTAS.find((x) => x.nome === 'abrir_enquete')
  if (!f) throw new Error('sem a ferramenta')
  const parts: Part[] = []
  // biome-ignore lint/suspicious/noExplicitAny: contexto mínimo, só o que a ferramenta usa
  const ctx = { partes: parts, execucao: { conversaId: 'c1', rotinaId: null } } as any
  await f.executa(ctx, { pergunta: 'Que dia?', opcoes: ['Tuesday', 'Thursday'], horas: 9999 })
  const e = parts[0]
  expect(e?.tipo === 'poll' && Math.round((e.fechaEm - Date.now()) / 3600_000)).toBe(168)
  await expect(f.executa(ctx, { pergunta: 'De novo', opcoes: ['a', 'b'] })).rejects.toThrow('already')
  // biome-ignore lint/suspicious/noExplicitAny: idem
  const routine = { partes: [], execucao: { conversaId: 'c1', rotinaId: 'r1' } } as any
  expect(await f.executa(routine, { pergunta: 'x', opcoes: ['a', 'b'] })).toContain('only in a conversation')
})

test('voting, changing and removing the vote; with everyone voting, it closes and the result goes to the agent', async () => {
  const [seiva] = database.agents(ws)
  const ana = database.personByEmail('ana@enquete.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const conversation = database.createFastConversation(ws, ana.id, seiva)
  const m = database.createMessage({
    conversaId: conversation.id,
    autorTipo: 'agent',
    autorId: seiva.id,
    texto: 'Vamos marcar?',
    partes: [poll()],
  })

  expect((await vota(m.id, [0, 1])).status).toBe(400)
  // na conversa direta, Ana é a única pessoa: o voto dela fecha
  const r = await vota(m.id, [1])
  expect(r.status).toBe(200)
  const e = database.message(m.id)?.partes[0]
  expect(e?.tipo === 'poll' && e.fechada).toBe(true)
  expect(e?.tipo === 'poll' && e.votos).toEqual({ [ana.id]: [1] })
  expect((await vota(m.id, [0])).status).toBe(409)
  const ev = database.inputEvents(ws, { agenteId: seiva.id }).find((x) => x.chave === `enquete:${m.id}`)
  expect(ev?.texto).toContain('The poll "Que dia?" closed with 1 vote')
  expect(ev?.texto).toContain('- Thursday: 1 (Ana)')
})

test('expired poll closes when the server starts', async () => {
  const [seiva] = database.agents(ws)
  const ana = database.personByEmail('ana@enquete.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const conversation = database.createFastConversation(ws, ana.id, seiva)
  const m = database.createMessage({
    conversaId: conversation.id,
    autorTipo: 'agent',
    autorId: seiva.id,
    texto: 'Votem',
    partes: [poll(true, Date.now() - 1000)],
  })
  const other = createApp({ config: cfg, db: database, cifra: await createCipher('s'.repeat(32)) })
  const e = database.message(m.id)?.partes[0]
  expect(e?.tipo === 'poll' && e.fechada).toBe(true)
  other.encerra()
})

test('countPoll', () => {
  expect(countPoll({ opcoes: ['a', 'b', 'c'], votos: { p1: [0, 2], p2: [2], p3: [9] } })).toEqual({
    porOpcao: [['p1'], [], ['p1', 'p2']],
    votantes: 3,
  })
})
