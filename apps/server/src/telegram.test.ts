/** ADR 0071: conversas pelo Telegram. Sem rede: a API do Telegram é trocada por uma falsa. */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, setSystemTime, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { pieces, TelegramBridge, telegramDecide } from './telegram'

setDefaultTimeout(30_000)

describe('chunks and decisions', () => {
  test('long text becomes chunks that fit, cut at a line', () => {
    const t = `${'a'.repeat(30)}\n${'b'.repeat(30)}\n${'c'.repeat(30)}`
    expect(pieces(t, 70)).toEqual([`${'a'.repeat(30)}\n${'b'.repeat(30)}`, 'c'.repeat(30)])
    expect(pieces('   ')).toEqual([])
  })
  test('only what comes back and asks for nothing typed is decided on Telegram', () => {
    expect(telegramDecide({ ferramenta: 'navegador_abrir', irreversivel: false })).toBe(true)
    expect(telegramDecide({ ferramenta: 'enviar_email', irreversivel: true })).toBe(false)
    expect(telegramDecide({ ferramenta: 'cofre_pedir' })).toBe(false)
    expect(telegramDecide({ ferramenta: 'perguntar' })).toBe(false)
    expect(telegramDecide({ ferramenta: 'x', reservada: true })).toBe(false)
  })
})

const TOKEN_BOT = '123456789:AAEexemploDeTokenDoBotFather_123456'
const dir = temporaryFolder('broto-telegram-')
const database = new Db()
const sent: { metodo: string; params: Record<string, unknown> }[] = []
const falsa = (async (url: string, init?: RequestInit) => {
  const method = String(url).split('/').pop() ?? ''
  const params = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
  if (method === 'getUpdates') {
    // espera como o long polling, até o servidor parar de ler
    await new Promise((r) => setTimeout(r, 50))
    return Response.json({ ok: true, result: [] })
  }
  sent.push({ metodo: method, params })
  if (method === 'getMe') return Response.json({ ok: true, result: { username: 'broto_teste_bot' } })
  return Response.json({ ok: true, result: true })
}) as unknown as typeof fetch

let created: ReturnType<typeof createApp>
let cookie = ''
let ws = ''
const request = async (method: string, path: string, body?: unknown) => {
  const r = await created.app.request(`http://localhost${path}`, {
    method: method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), cookie },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  // biome-ignore lint/suspicious/noExplicitAny: resposta de teste, conferida com expect
  return { status: r.status, dados: (await r.json().catch(() => null)) as any }
}
const lastOne = (method: string) => [...sent].reverse().find((x) => x.metodo === method)

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
  created = createApp({
    config: cfg,
    db: database,
    cifra: await createCipher('s'.repeat(32)),
    fetchTelegram: falsa,
  })
  const r = await created.app.request('http://localhost/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Ana', email: 'ana@tg.test', senha: 'senha-bem-longa-1' }),
  })
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
})
afterAll(() => {
  created.telegram.encerra()
  created.encerra()
  rmSync(dir, { recursive: true, force: true })
})

test('connects the bot, links a chat by link, talks both ways and disconnects', async () => {
  const tg = created.telegram
  expect((await request('PUT', `/api/w/${ws}/telegram`, { token: 'lixo' })).status).toBe(400)
  const enable = await request('PUT', `/api/w/${ws}/telegram`, { token: TOKEN_BOT })
  expect(enable.dados).toEqual({ usuario: 'broto_teste_bot' })
  expect(database.secret(ws, 'telegram:bot')).not.toContain(TOKEN_BOT)

  const [seiva] = database.agents(ws)
  if (!seiva) throw new Error('sem agente')
  const link = await request('POST', `/api/w/${ws}/telegram/link`, { agenteId: seiva.id })
  const code = String(link.dados.link).split('start=')[1] ?? ''
  expect(link.dados.link).toStartWith('https://t.me/broto_teste_bot?start=')

  // chat que ninguém ligou recebe o caminho para ligar
  await tg.handle(ws, TOKEN_BOT, { update_id: 1, message: { chat: { id: 99, type: 'private' }, text: 'oi' } })
  expect(String(lastOne('sendMessage')?.params.text)).toContain('is not linked to an agent yet')

  await tg.handle(ws, TOKEN_BOT, {
    update_id: 2,
    message: { chat: { id: 42, type: 'private', first_name: 'Ana' }, text: `/start ${code}` },
  })
  expect(String(lastOne('sendMessage')?.params.text)).toStartWith('Pronto! Este chat fala com Seiva')
  // o link vale uma vez só
  await tg.handle(ws, TOKEN_BOT, {
    update_id: 3,
    message: { chat: { id: 43, type: 'private' }, text: `/start ${code}` },
  })
  expect(String(lastOne('sendMessage')?.params.text)).toContain('expired or was already used')

  const state = await request('GET', `/api/w/${ws}/telegram`)
  expect(state.dados.bot).toEqual({ usuario: 'broto_teste_bot' })
  expect(state.dados.chats).toHaveLength(1)
  const chat = state.dados.chats[0]
  expect(chat).not.toHaveProperty('tokenCifrado')

  // o que a pessoa escreve vira mensagem dela na conversa direta com o agente
  await tg.handle(ws, TOKEN_BOT, {
    update_id: 4,
    message: { chat: { id: 42, type: 'private' }, text: 'Resuma meu dia' },
  })
  const ana = database.personByEmail('ana@tg.test')
  const herOwn = database.messages(chat.conversaId).filter((m) => m.autorTipo === 'person')
  expect(herOwn.at(-1)?.texto).toBe('Resuma meu dia')
  expect(herOwn.at(-1)?.autorId).toBe(ana?.id)

  // a resposta do agente nessa conversa volta ao chat
  const response = database.createMessage({
    conversaId: chat.conversaId,
    autorTipo: 'agent',
    autorId: seiva.id,
    texto: 'You have two meetings today.',
  })
  created.avisa(ws, { tipo: 'mensagem', conversaId: chat.conversaId, mensagem: response })
  await Bun.sleep(20)
  expect(lastOne('sendMessage')?.params).toMatchObject({
    chat_id: '42',
    text: 'You have two meetings today.',
  })

  // botão de um pedido que não existe mais não decide nada
  await tg.handle(ws, TOKEN_BOT, {
    update_id: 5,
    callback_query: {
      id: 'q1',
      data: 'ap:naoexiste:a',
      message: { chat: { id: 42, type: 'private' }, message_id: 7 },
    },
  })
  expect(lastOne('answerCallbackQuery')?.params.text).toBe('Este pedido já foi decidido.')

  // chat que não é privado (grupo, canal) é ignorado: nem mensagem nem botão, nem resposta
  const before = sent.length
  const msgsBefore = database.messages(chat.conversaId).length
  await tg.handle(ws, TOKEN_BOT, {
    update_id: 50,
    message: { chat: { id: 42, type: 'group' }, text: 'oi do grupo' },
  })
  await tg.handle(ws, TOKEN_BOT, {
    update_id: 51,
    message: { chat: { id: 42, type: 'supergroup' }, text: `/start ${code}` },
  })
  await tg.handle(ws, TOKEN_BOT, {
    update_id: 52,
    callback_query: {
      id: 'q2',
      data: 'ap:naoexiste:a',
      message: { chat: { id: 42, type: 'group' }, message_id: 8 },
    },
  })
  expect(sent.length).toBe(before)
  expect(database.messages(chat.conversaId).length).toBe(msgsBefore)

  // desligar revoga o token do chat: escrever de novo pede para ligar
  expect((await request('DELETE', `/api/w/${ws}/telegram/chats/${chat.id}`)).status).toBe(200)
  await tg.handle(ws, TOKEN_BOT, {
    update_id: 6,
    message: { chat: { id: 42, type: 'private' }, text: 'oi de novo' },
  })
  expect(String(lastOne('sendMessage')?.params.text)).toContain('is not linked to an agent yet')

  expect((await request('DELETE', `/api/w/${ws}/telegram`)).status).toBe(200)
  expect(database.secret(ws, 'telegram:bot')).toBeNull()
  expect((await request('GET', `/api/w/${ws}/telegram`)).dados.bot).toBeNull()
})

test('the connect link is valid for 15 minutes and only in the workspace that generated it', async () => {
  const bridge = new TelegramBridge({
    db: database,
    cifra: await createCipher('s'.repeat(32)),
    chamaApi: async () => new Response(null, { status: 403 }),
    publicUrl: 'http://localhost',
    fetch: falsa,
  })
  await bridge.configure(ws, TOKEN_BOT)
  const personId = database.personByEmail('ana@tg.test')?.id ?? ''
  const [seiva] = database.agents(ws)
  if (!seiva) throw new Error('sem agente')
  const newCode = () => String(bridge.code(ws, personId, seiva.id)?.link).split('start=')[1] ?? ''
  const doOpen = (inWorkspace: string, code: string) =>
    bridge.handle(inWorkspace, TOKEN_BOT, {
      update_id: 1,
      message: { chat: { id: 70, type: 'private' }, text: `/start ${code}` },
    })
  const response = () => String(lastOne('sendMessage')?.params.text)
  const start = Date.now()
  try {
    const at14 = newCode()
    setSystemTime(new Date(start + 14 * 60_000))
    await doOpen(ws, at14)
    expect(response()).toBe('Você não pode falar com Seiva.')

    setSystemTime(new Date(start))
    const at16 = newCode()
    setSystemTime(new Date(start + 16 * 60_000))
    await doOpen(ws, at16)
    expect(response()).toContain('venceu ou já foi usado')

    setSystemTime()
    await doOpen('outro-workspace', newCode())
    expect(response()).toContain('venceu ou já foi usado')
    expect(database.telegramChats(ws)).toHaveLength(0)
  } finally {
    setSystemTime()
    bridge.remove(ws)
  }
})
