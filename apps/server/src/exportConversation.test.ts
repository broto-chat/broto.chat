/** Baixar a conversa ou uma thread em Markdown. */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { translate } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-exporta-')
const database = new Db()
let app: ReturnType<typeof createApp>
const session: Record<string, { cookie: string; ws: string }> = {}

const enter = async (email: string) => {
  const r = await app.app.request('http://localhost/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: email.split('@')[0], email, senha: 'senha-bem-longa-1' }),
  })
  session[email] = {
    cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '',
    ws: ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? '',
  }
}

beforeAll(async () => {
  app = createApp({
    config: config({
      DATA_DIR: dir,
      OLLAMA_URL: 'http://127.0.0.1:1',
      CADASTRO_ABERTO: 'true',
      LIMITE_TENTATIVAS: '1000',
    }),
    db: database,
    cifra: await createCipher('x'.repeat(32)),
  })
  await enter('ana@exp.test')
  await enter('bia@exp.test')
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

test('the conversation and the thread in Markdown; from another workspace, no', async () => {
  const { cookie, ws } = session['ana@exp.test'] as { cookie: string; ws: string }
  const [seiva] = database.agents(ws)
  const ana = database.personByEmail('ana@exp.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const conversation = database.createFastConversation(ws, ana.id, seiva)
  const root = database.createMessage({
    conversaId: conversation.id,
    autorTipo: 'person',
    autorId: ana.id,
    texto: 'Oi, Seiva.',
  })
  database.createMessage({
    conversaId: conversation.id,
    autorTipo: 'agent',
    autorId: seiva.id,
    texto: 'Oi! Em que ajudo?',
  })
  database.createMessage({
    conversaId: conversation.id,
    threadId: root.id,
    autorTipo: 'agent',
    autorId: seiva.id,
    texto: 'Na thread.',
  })

  const r = await app.app.request(`http://localhost/api/w/${ws}/conversations/${conversation.id}/export`, {
    headers: { cookie },
  })
  expect(r.status).toBe(200)
  expect(r.headers.get('content-type')).toBe('text/markdown; charset=utf-8')
  expect(r.headers.get('content-disposition')).toContain('attachment;')
  const md = await r.text()
  expect(md).toContain('**ana** ·')
  expect(md).toContain(`**${seiva.nome}** ·`)
  expect(md).toContain('Oi! Em que ajudo?')
  expect(md).not.toContain('Na thread.')

  const t = await app.app.request(
    `http://localhost/api/w/${ws}/conversations/${conversation.id}/export?thread=${root.id}`,
    {
      headers: { cookie },
    },
  )
  const mdt = await t.text()
  expect(mdt).toContain('# Thread em')
  expect(mdt).toContain('Na thread.')

  const other = session['bia@exp.test'] as { cookie: string; ws: string }
  const outside = await app.app.request(
    `http://localhost/api/w/${other.ws}/conversations/${conversation.id}/export`,
    {
      headers: { cookie: other.cookie },
    },
  )
  expect(outside.status).toBe(404)
})

test('the file follows the language of whoever downloads it, one request at a time', async () => {
  const { cookie, ws } = session['ana@exp.test'] as { cookie: string; ws: string }
  const [seiva] = database.agents(ws)
  const ana = database.personByEmail('ana@exp.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const conversation = database.createFastConversation(ws, ana.id, seiva)
  const root = database.createMessage({
    conversaId: conversation.id,
    autorTipo: 'person',
    autorId: 'gone',
    texto: 'Oi.',
  })
  const download = async (query = '') => {
    const r = await app.app.request(
      `http://localhost/api/w/${ws}/conversations/${conversation.id}/export${query}`,
      { headers: { cookie } },
    )
    const file = decodeURIComponent(r.headers.get('content-disposition')?.split("''")[1] ?? '')
    return { md: await r.text(), file }
  }

  database.updatePerson(ana.id, { idioma: 'pt-BR' })
  const pt = await download()
  expect(pt.md).toContain(`# Conversa com ${seiva.nome}`)
  expect(pt.md).toContain('exportada em ')
  expect(pt.md).toContain('**alguém** ·')
  expect(pt.file).toBe(`Conversa com ${seiva.nome}.md`)
  expect((await download(`?thread=${root.id}`)).md).toContain('# Thread em Conversa com')

  database.updatePerson(ana.id, { idioma: 'en' })
  const en = await download()
  expect(en.md).toContain(`# Conversation with ${seiva.nome}`)
  expect(en.md).toContain('exported on ')
  expect(en.md).toContain('**someone** ·')
  expect(en.file).toBe(`Conversation with ${seiva.nome}.md`)
  expect((await download(`?thread=${root.id}`)).md).toContain('# Thread in Conversation with')

  const global = translate('chatMd.noMessages')
  database.updatePerson(ana.id, { idioma: 'pt-BR' })
  await download()
  expect(translate('chatMd.noMessages')).toBe(global)
})
