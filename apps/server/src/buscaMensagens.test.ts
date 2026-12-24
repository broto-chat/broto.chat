/** ADR 0067: busca nas mensagens do workspace. Sem rede. */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-busca-')
const banco = new Db()
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''

const pede = async (caminho: string) => {
  const r = await app.app.request(`http://localhost${caminho}`, { headers: { cookie } })
  // biome-ignore lint/suspicious/noExplicitAny: resposta de teste, conferida com expect
  return { status: r.status, dados: (await r.json().catch(() => null)) as any }
}

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
  app = createApp({ config: cfg, db: banco, cifra: await createCipher('s'.repeat(32)) })
  const r = await app.app.request('http://localhost/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Ana', email: 'ana@busca.test', senha: 'senha-bem-longa-1' }),
  })
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

test('finds by prefix and without accents, newest first, only in what the person sees', async () => {
  const [seiva] = banco.agents(ws)
  const ana = banco.personByEmail('ana@busca.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const dela = banco.createFastConversation(ws, ana.id, seiva)
  const a = banco.createMessage({
    conversaId: dela.id,
    autorTipo: 'person',
    autorId: ana.id,
    texto: 'Revise a migração do faturamento',
  })
  const b = banco.createMessage({
    conversaId: dela.id,
    autorTipo: 'agent',
    autorId: seiva.id,
    texto: 'A migracao do faturamento está pronta.',
  })
  banco.createMessage({
    conversaId: dela.id,
    autorTipo: 'system',
    autorId: null,
    texto: 'faturamento arquivado',
  })
  // conversa de outra pessoa: não aparece
  const bia = banco.createPerson('bia@busca.test', 'Bia', 'x')
  const outra = banco.createFastConversation(ws, bia.id, seiva)
  banco.createMessage({
    conversaId: outra.id,
    autorTipo: 'person',
    autorId: bia.id,
    texto: 'faturamento secreto',
  })

  const r = await pede(`/api/w/${ws}/messages/search?q=${encodeURIComponent('Migração fatur')}`)
  expect(r.status).toBe(200)
  expect(r.dados.map((x: { id: string }) => x.id)).toEqual([b.id, a.id])
  expect(r.dados[0].trecho).toContain('\u0002migracao\u0003')

  const so = await pede(`/api/w/${ws}/messages/search?q=faturamento&de=${seiva.id}`)
  expect(so.dados.map((x: { id: string }) => x.id)).toEqual([b.id])

  // editar a mensagem atualiza o índice
  banco.updateMessage(a.id, { texto: 'Revise o contrato' })
  const depois = await pede(`/api/w/${ws}/messages/search?q=fatura`)
  expect(depois.dados.map((x: { id: string }) => x.id)).toEqual([b.id])
  expect(
    (await pede(`/api/w/${ws}/messages/search?q=contrato`)).dados.map((x: { id: string }) => x.id),
  ).toEqual([a.id])
  expect((await pede(`/api/w/${ws}/messages/search?q=a`)).dados).toEqual([])
})
