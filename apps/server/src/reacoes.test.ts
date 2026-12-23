/** Reações nas mensagens: pessoa e agente, sem rede. */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { FERRAMENTAS } from '@broto/motor'
import type { Aviso, Mensagem } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { criaCifra } from './cifra'

setDefaultTimeout(30_000)

const dir = pastaTemporaria('broto-reacoes-')
const banco = new Banco()
let app: ReturnType<typeof criaApp>
let cookie = ''
let ws = ''

const reage = (id: string, emoji: string) =>
  app.app.request(`http://localhost/api/w/${ws}/messages/${id}/reaction`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ emoji }),
  })

beforeAll(async () => {
  app = criaApp({
    config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' }),
    db: banco,
    cifra: await criaCifra('s'.repeat(32)),
  })
  const r = await app.app.request('http://localhost/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Ana', email: 'ana@reacoes.test', senha: 'senha-bem-longa-1' }),
  })
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

test('the person adds and removes the reaction; emoji outside the list is refused; the list returns with the messages', async () => {
  const [seiva] = banco.agentes(ws)
  const ana = banco.pessoaPorEmail('ana@reacoes.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const conv = banco.criaConversaRapida(ws, ana.id, seiva)
  const m = banco.criaMensagem({
    conversaId: conv.id,
    autorTipo: 'agente',
    autorId: seiva.id,
    texto: 'Pronto.',
  })

  const r1 = await reage(m.id, '🎉')
  expect(r1.status).toBe(200)
  expect(((await r1.json()) as Mensagem).reacoes).toEqual([
    { emoji: '🎉', quem: [{ tipo: 'pessoa', id: ana.id }] },
  ])
  expect(banco.mensagens(conv.id).find((x) => x.id === m.id)?.reacoes?.[0]?.emoji).toBe('🎉')

  const r2 = await reage(m.id, '🎉')
  expect(((await r2.json()) as Mensagem).reacoes).toBeUndefined()

  expect((await reage(m.id, '💩')).status).toBe(400)
  expect((await reage('nao-existe', '👍')).status).toBe(404)
})

test('the agent reacts to the person last message and it is recorded that it reacted', async () => {
  const f = FERRAMENTAS.find((x) => x.nome === 'reagir')
  if (!f) throw new Error('sem a ferramenta')
  const [seiva] = banco.agentes(ws)
  const ana = banco.pessoaPorEmail('ana@reacoes.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const conv = banco.criaConversaRapida(ws, ana.id, seiva)
  const antes = Date.now() - 1
  banco.criaMensagem({ conversaId: conv.id, autorTipo: 'pessoa', autorId: ana.id, texto: 'primeira' })
  const ultima = banco.criaMensagem({
    conversaId: conv.id,
    autorTipo: 'pessoa',
    autorId: ana.id,
    texto: 'valeu!',
  })
  const avisos: Aviso[] = []
  const ctx = {
    db: banco,
    agente: seiva,
    execucao: { conversaId: conv.id, threadId: null },
    avisa: (a: Aviso) => void avisos.push(a),
  } as unknown as Parameters<typeof f.executa>[0]

  expect(await f.executa(ctx, { emoji: '🙏' })).toBe('Reacted 🙏.')
  expect(banco.mensagem(ultima.id)?.reacoes).toEqual([
    { emoji: '🙏', quem: [{ tipo: 'agente', id: seiva.id }] },
  ])
  expect(avisos[0]?.tipo).toBe('mensagem-alterada')
  expect(banco.agenteReagiuDesde(seiva.id, conv.id, antes)).toBe(true)

  await expect(f.executa(ctx, { emoji: '💩' })).rejects.toThrow('not in the list')
  await expect(f.executa(ctx, { emoji: '👍', mensagem: 'outra-conversa' })).rejects.toThrow('did not find')
})
