/** ADR 0064: cartão de opções no fim da resposta. Um toque responde, uma vez só. Sem rede. */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { FERRAMENTAS } from '@broto/engine'
import type { Part } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-escolhas-')
const database = new Db()
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''

const request = async (method: string, path: string, body?: unknown) => {
  const r = await app.app.request(`http://localhost${path}`, {
    method: method,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  // biome-ignore lint/suspicious/noExplicitAny: resposta de teste, conferida com expect
  const data: any = await r.json().catch(() => null)
  return { status: r.status, dados: data }
}

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
  app = createApp({ config: cfg, db: database, cifra: await createCipher('s'.repeat(32)) })
  const r = await request('POST', '/api/account/signup', {
    nome: 'Ana',
    email: 'ana@escolhas.test',
    senha: 'senha-bem-longa-1',
  })
  ws = r.dados.workspaces[0].id
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

test('the tool puts the card in the reply: 2 to 6 options, no repeats, one per reply', async () => {
  const f = FERRAMENTAS.find((x) => x.nome === 'oferecer_escolhas')
  if (!f) throw new Error('sem a ferramenta')
  const parts: Part[] = []
  // biome-ignore lint/suspicious/noExplicitAny: contexto mínimo, só o que a ferramenta usa
  const ctx = { partes: parts } as any
  const ok = await f.executa(ctx, { pergunta: 'Qual ambiente?', opcoes: [' Production ', 'Staging'] })
  expect(ok).toContain('card')
  expect(parts).toEqual([{ tipo: 'choices', pergunta: 'Qual ambiente?', opcoes: ['Production', 'Staging'] }])
  await expect(f.executa(ctx, { pergunta: 'De novo?', opcoes: ['a', 'b'] })).rejects.toThrow('already')
  const empty = { partes: [] } as unknown as typeof ctx
  await expect(f.executa(empty, { pergunta: 'x', opcoes: ['only one'] })).rejects.toThrow('2 to 6')
  await expect(f.executa(empty, { pergunta: 'x', opcoes: ['A', 'a'] })).rejects.toThrow('repeated')
})

test('one tap replies: the choice becomes the person message and the card closes for everyone', async () => {
  const [seiva] = database.agents(ws)
  if (!seiva) throw new Error('sem agente')
  const ana = database.personByEmail('ana@escolhas.test')
  if (!ana) throw new Error('sem pessoa')
  const conversation = database.createFastConversation(ws, ana.id, seiva)
  const m = database.createMessage({
    conversaId: conversation.id,
    autorTipo: 'agent',
    autorId: seiva.id,
    texto: 'Posso seguir de dois jeitos.',
    partes: [{ tipo: 'choices', pergunta: 'Qual ambiente?', opcoes: ['Production', 'Staging'] }],
  })

  expect((await request('POST', `/api/w/${ws}/messages/${m.id}/choice`, { opcao: 5 })).status).toBe(400)
  const r = await request('POST', `/api/w/${ws}/messages/${m.id}/choice`, { opcao: 1 })
  expect(r.status).toBe(200)
  expect(r.dados.resposta.texto).toBe('> Qual ambiente?\nStaging')
  expect(r.dados.resposta.autorTipo).toBe('person')
  const card = database.message(m.id)?.partes[0]
  expect(card?.tipo === 'choices' && card.resposta?.opcao).toBe(1)
  expect(card?.tipo === 'choices' && card.resposta?.pessoaId).toBe(ana.id)

  const again = await request('POST', `/api/w/${ws}/messages/${m.id}/choice`, { opcao: 0 })
  expect(again.status).toBe(409)
  const herOwn = database.messages(conversation.id).filter((x) => x.autorTipo === 'person')
  expect(herOwn).toHaveLength(1)

  const without = database.createMessage({
    conversaId: conversation.id,
    autorTipo: 'agent',
    autorId: seiva.id,
    texto: 'oi',
  })
  expect((await request('POST', `/api/w/${ws}/messages/${without.id}/choice`, { opcao: 0 })).status).toBe(404)
})
