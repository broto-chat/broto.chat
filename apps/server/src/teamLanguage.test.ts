import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-team-language-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof createApp>
const db = new Db()

beforeAll(async () => {
  app = createApp({ config: cfg, db, cifra: await createCipher('y'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

type Named = { nome: string }
type Panel = { grupos: Named[]; provedores: Named[] }

const team = async (language: string, email: string) => {
  let cookie = ''
  const request = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const r = await app.app.request(path, {
      method,
      headers: { 'content-type': 'application/json', 'accept-language': language, cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie
    return (await r.json()) as T
  }
  const signed = await request<{ workspaces: { id: string }[] }>('POST', '/api/account/signup', {
    nome: 'Rita',
    email,
    senha: '12345678',
  })
  const id = signed.workspaces[0]?.id ?? ''
  const workspace = await request<Panel>('GET', `/api/w/${id}`)
  const inbox = await request<unknown>('GET', `/api/w/${id}/inbox`)
  return {
    id,
    request,
    channels: db.channels(id).map((c) => c.nome),
    inbox: JSON.stringify(inbox),
    skills: db.skills(id).map((s) => [s.titulo, s.descricao].join(' | ')),
    tools: workspace.grupos.map((g) => g.nome),
    providers: workspace.provedores.map((p) => p.nome),
    welcome: db
      .conversationsOf(id, db.personByEmail(email)?.id ?? '')
      .flatMap((c) => db.messages(c.id))
      .map((m) => m.texto)
      .join('\n'),
  }
}

describe('team language', () => {
  test('the first message points to the settings menu by its real name', async () => {
    const pt = await team('pt-BR', 'menu-pt@example.com')
    const en = await team('en', 'menu-en@example.com')
    expect(pt.welcome).toContain('Configurações › IA e uso')
    expect(en.welcome).toContain('Settings › AI and usage')
    expect(pt.welcome + en.welcome).not.toMatch(/› (Providers|Provedores)/)
  })

  test('a Portuguese team has no English system texts, and English stays English', async () => {
    const pt = await team('pt-BR', 'pt@example.com')
    const en = await team('en', 'en@example.com')
    const again = await team('pt-BR', 'pt2@example.com')
    expect(pt.channels).toEqual(['geral'])
    expect(en.channels).toEqual(['general'])
    expect(pt.skills.join()).toContain('Ata de reunião')
    expect(pt.skills.join()).not.toContain('Meeting minutes')
    expect(en.skills.join()).toContain('Meeting minutes')
    expect(pt.tools).not.toContain('Memory')
    expect(en.tools).toContain('Memory')
    expect(pt.providers).not.toContain('Demo (no AI)')
    expect(en.providers).toContain('Demo (no AI)')
    expect(pt.inbox).toContain('Mensagem direta')
    expect(pt.inbox).not.toContain('Direct message')
    expect(en.inbox).toContain('Direct message')
    expect(again.tools).toEqual(pt.tools)
  })

  test('changing the account language rewrites only the untouched system texts', async () => {
    const { id, request } = await team('pt-BR', 'switch@example.com')
    const texts = () => ({
      skills: db.skills(id).map((s) => s.titulo),
      role: db.agents(id)[0]?.funcao,
      channel: db.channels(id)[0]?.descricao,
    })
    const before = texts()
    const edited = db.skills(id)[0]
    db.updateSkill(edited?.id ?? '', { titulo: 'Meu título' })
    await request('PATCH', '/api/account', { idioma: 'en' })
    const en = texts()
    expect(en.role).toBe('Right hand')
    expect(en.channel).toBe('Everyone on the team')
    expect(en.skills).toContain('Meu título')
    expect(en.skills.join()).not.toBe(before.skills.join())
    expect(db.channels(id).map((c) => c.nome)).toEqual(['geral'])
    await request('PATCH', '/api/account', { idioma: 'pt-BR' })
    expect(texts().role).toBe(before.role)
    expect(texts().channel).toBe(before.channel)
    expect(texts().skills).toContain('Meu título')
  })
  test('a team created in English follows the language switch and keeps its channel name', async () => {
    const { id, request } = await team('en', 'english-switch@example.com')
    await request('PATCH', '/api/account', { idioma: 'pt-BR' })
    expect(db.channels(id).map((c) => [c.nome, c.descricao])).toEqual([['general', 'Todo mundo do time']])
  })
})

test('a team created without a name is named in the language of who signed up', async () => {
  const nameOf = async (language: string, email: string) => {
    const r = await app.app.request('/api/account/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'accept-language': language },
      body: JSON.stringify({ nome: 'Rita Lima', email, senha: '12345678' }),
    })
    return ((await r.json()) as { workspaces: Named[] }).workspaces[0]?.nome
  }

  expect(await nameOf('en-US', 'name-en@example.com')).toBe("Rita's team")
  expect(await nameOf('pt-BR', 'name-pt@example.com')).toBe('Time de Rita')
})
