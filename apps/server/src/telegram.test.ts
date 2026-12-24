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
const banco = new Db()
const enviadas: { metodo: string; params: Record<string, unknown> }[] = []
const falsa = (async (url: string, init?: RequestInit) => {
  const metodo = String(url).split('/').pop() ?? ''
  const params = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
  if (metodo === 'getUpdates') {
    // espera como o long polling, até o servidor parar de ler
    await new Promise((r) => setTimeout(r, 50))
    return Response.json({ ok: true, result: [] })
  }
  enviadas.push({ metodo, params })
  if (metodo === 'getMe') return Response.json({ ok: true, result: { username: 'broto_teste_bot' } })
  return Response.json({ ok: true, result: true })
}) as unknown as typeof fetch

let criado: ReturnType<typeof createApp>
let cookie = ''
let ws = ''
const pede = async (metodo: string, caminho: string, corpo?: unknown) => {
  const r = await criado.app.request(`http://localhost${caminho}`, {
    method: metodo,
    headers: { ...(corpo ? { 'content-type': 'application/json' } : {}), cookie },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  // biome-ignore lint/suspicious/noExplicitAny: resposta de teste, conferida com expect
  return { status: r.status, dados: (await r.json().catch(() => null)) as any }
}
const ultima = (metodo: string) => [...enviadas].reverse().find((x) => x.metodo === metodo)

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
  criado = createApp({
    config: cfg,
    db: banco,
    cifra: await createCipher('s'.repeat(32)),
    fetchTelegram: falsa,
  })
  const r = await criado.app.request('http://localhost/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Ana', email: 'ana@tg.test', senha: 'senha-bem-longa-1' }),
  })
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
})
afterAll(() => {
  criado.telegram.encerra()
  criado.encerra()
  rmSync(dir, { recursive: true, force: true })
})

test('connects the bot, links a chat by link, talks both ways and disconnects', async () => {
  const tg = criado.telegram
  expect((await pede('PUT', `/api/w/${ws}/telegram`, { token: 'lixo' })).status).toBe(400)
  const liga = await pede('PUT', `/api/w/${ws}/telegram`, { token: TOKEN_BOT })
  expect(liga.dados).toEqual({ usuario: 'broto_teste_bot' })
  expect(banco.secret(ws, 'telegram:bot')).not.toContain(TOKEN_BOT)

  const [seiva] = banco.agents(ws)
  if (!seiva) throw new Error('sem agente')
  const link = await pede('POST', `/api/w/${ws}/telegram/link`, { agenteId: seiva.id })
  const codigo = String(link.dados.link).split('start=')[1] ?? ''
  expect(link.dados.link).toStartWith('https://t.me/broto_teste_bot?start=')

  // chat que ninguém ligou recebe o caminho para ligar
  await tg.trata(ws, TOKEN_BOT, { update_id: 1, message: { chat: { id: 99, type: 'private' }, text: 'oi' } })
  expect(String(ultima('sendMessage')?.params.text)).toContain('is not linked to an agent yet')

  await tg.trata(ws, TOKEN_BOT, {
    update_id: 2,
    message: { chat: { id: 42, type: 'private', first_name: 'Ana' }, text: `/start ${codigo}` },
  })
  expect(String(ultima('sendMessage')?.params.text)).toStartWith('Pronto! Este chat fala com Seiva')
  // o link vale uma vez só
  await tg.trata(ws, TOKEN_BOT, {
    update_id: 3,
    message: { chat: { id: 43, type: 'private' }, text: `/start ${codigo}` },
  })
  expect(String(ultima('sendMessage')?.params.text)).toContain('expired or was already used')

  const estado = await pede('GET', `/api/w/${ws}/telegram`)
  expect(estado.dados.bot).toEqual({ usuario: 'broto_teste_bot' })
  expect(estado.dados.chats).toHaveLength(1)
  const chat = estado.dados.chats[0]
  expect(chat).not.toHaveProperty('tokenCifrado')

  // o que a pessoa escreve vira mensagem dela na conversa direta com o agente
  await tg.trata(ws, TOKEN_BOT, {
    update_id: 4,
    message: { chat: { id: 42, type: 'private' }, text: 'Resuma meu dia' },
  })
  const ana = banco.personByEmail('ana@tg.test')
  const dela = banco.messages(chat.conversaId).filter((m) => m.autorTipo === 'person')
  expect(dela.at(-1)?.texto).toBe('Resuma meu dia')
  expect(dela.at(-1)?.autorId).toBe(ana?.id)

  // a resposta do agente nessa conversa volta ao chat
  const resposta = banco.createMessage({
    conversaId: chat.conversaId,
    autorTipo: 'agent',
    autorId: seiva.id,
    texto: 'You have two meetings today.',
  })
  criado.avisa(ws, { tipo: 'mensagem', conversaId: chat.conversaId, mensagem: resposta })
  await Bun.sleep(20)
  expect(ultima('sendMessage')?.params).toMatchObject({ chat_id: '42', text: 'You have two meetings today.' })

  // botão de um pedido que não existe mais não decide nada
  await tg.trata(ws, TOKEN_BOT, {
    update_id: 5,
    callback_query: {
      id: 'q1',
      data: 'ap:naoexiste:a',
      message: { chat: { id: 42, type: 'private' }, message_id: 7 },
    },
  })
  expect(ultima('answerCallbackQuery')?.params.text).toBe('Este pedido já foi decidido.')

  // chat que não é privado (grupo, canal) é ignorado: nem mensagem nem botão, nem resposta
  const antes = enviadas.length
  const msgsAntes = banco.messages(chat.conversaId).length
  await tg.trata(ws, TOKEN_BOT, {
    update_id: 50,
    message: { chat: { id: 42, type: 'group' }, text: 'oi do grupo' },
  })
  await tg.trata(ws, TOKEN_BOT, {
    update_id: 51,
    message: { chat: { id: 42, type: 'supergroup' }, text: `/start ${codigo}` },
  })
  await tg.trata(ws, TOKEN_BOT, {
    update_id: 52,
    callback_query: {
      id: 'q2',
      data: 'ap:naoexiste:a',
      message: { chat: { id: 42, type: 'group' }, message_id: 8 },
    },
  })
  expect(enviadas.length).toBe(antes)
  expect(banco.messages(chat.conversaId).length).toBe(msgsAntes)

  // desligar revoga o token do chat: escrever de novo pede para ligar
  expect((await pede('DELETE', `/api/w/${ws}/telegram/chats/${chat.id}`)).status).toBe(200)
  await tg.trata(ws, TOKEN_BOT, {
    update_id: 6,
    message: { chat: { id: 42, type: 'private' }, text: 'oi de novo' },
  })
  expect(String(ultima('sendMessage')?.params.text)).toContain('is not linked to an agent yet')

  expect((await pede('DELETE', `/api/w/${ws}/telegram`)).status).toBe(200)
  expect(banco.secret(ws, 'telegram:bot')).toBeNull()
  expect((await pede('GET', `/api/w/${ws}/telegram`)).dados.bot).toBeNull()
})

test('the connect link is valid for 15 minutes and only in the workspace that generated it', async () => {
  const ponte = new TelegramBridge({
    db: banco,
    cifra: await createCipher('s'.repeat(32)),
    chamaApi: async () => new Response(null, { status: 403 }),
    publicUrl: 'http://localhost',
    fetch: falsa,
  })
  await ponte.configure(ws, TOKEN_BOT)
  const pessoaId = banco.personByEmail('ana@tg.test')?.id ?? ''
  const [seiva] = banco.agents(ws)
  if (!seiva) throw new Error('sem agente')
  const novoCodigo = () => String(ponte.code(ws, pessoaId, seiva.id)?.link).split('start=')[1] ?? ''
  const abre = (noWorkspace: string, codigo: string) =>
    ponte.trata(noWorkspace, TOKEN_BOT, {
      update_id: 1,
      message: { chat: { id: 70, type: 'private' }, text: `/start ${codigo}` },
    })
  const resposta = () => String(ultima('sendMessage')?.params.text)
  const inicio = Date.now()
  try {
    const aos14 = novoCodigo()
    setSystemTime(new Date(inicio + 14 * 60_000))
    await abre(ws, aos14)
    expect(resposta()).toBe('Você não pode falar com Seiva.')

    setSystemTime(new Date(inicio))
    const aos16 = novoCodigo()
    setSystemTime(new Date(inicio + 16 * 60_000))
    await abre(ws, aos16)
    expect(resposta()).toContain('venceu ou já foi usado')

    setSystemTime()
    await abre('outro-workspace', novoCodigo())
    expect(resposta()).toContain('venceu ou já foi usado')
    expect(banco.telegramChats(ws)).toHaveLength(0)
  } finally {
    setSystemTime()
    ponte.remove(ws)
  }
})
