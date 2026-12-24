/** Baixar a conversa ou uma thread em Markdown. */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-exporta-')
const banco = new Db()
let app: ReturnType<typeof createApp>
const sessao: Record<string, { cookie: string; ws: string }> = {}

const entra = async (email: string) => {
  const r = await app.app.request('http://localhost/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: email.split('@')[0], email, senha: 'senha-bem-longa-1' }),
  })
  sessao[email] = {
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
    db: banco,
    cifra: await createCipher('x'.repeat(32)),
  })
  await entra('ana@exp.test')
  await entra('bia@exp.test')
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

test('the conversation and the thread in Markdown; from another workspace, no', async () => {
  const { cookie, ws } = sessao['ana@exp.test'] as { cookie: string; ws: string }
  const [seiva] = banco.agents(ws)
  const ana = banco.personByEmail('ana@exp.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const conv = banco.createFastConversation(ws, ana.id, seiva)
  const raiz = banco.createMessage({
    conversaId: conv.id,
    autorTipo: 'person',
    autorId: ana.id,
    texto: 'Oi, Seiva.',
  })
  banco.createMessage({
    conversaId: conv.id,
    autorTipo: 'agent',
    autorId: seiva.id,
    texto: 'Oi! Em que ajudo?',
  })
  banco.createMessage({
    conversaId: conv.id,
    threadId: raiz.id,
    autorTipo: 'agent',
    autorId: seiva.id,
    texto: 'Na thread.',
  })

  const r = await app.app.request(`http://localhost/api/w/${ws}/conversations/${conv.id}/export`, {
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
    `http://localhost/api/w/${ws}/conversations/${conv.id}/export?thread=${raiz.id}`,
    {
      headers: { cookie },
    },
  )
  const mdt = await t.text()
  expect(mdt).toContain('# Thread em')
  expect(mdt).toContain('Na thread.')

  const outra = sessao['bia@exp.test'] as { cookie: string; ws: string }
  const fora = await app.app.request(`http://localhost/api/w/${outra.ws}/conversations/${conv.id}/export`, {
    headers: { cookie: outra.cookie },
  })
  expect(fora.status).toBe(404)
})
