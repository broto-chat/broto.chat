import { expect, test } from 'bun:test'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { createApp } from './app'
import { createCipher } from './cipher'
import { registerCopy } from './health'
import type { LinkPreviews } from './linkPreview'
import { createLog, ErrorLog, withoutPersonalData } from './observability'

const TOKEN = `brt_${'Zz9Yy8Xx'.repeat(5)}`
const CONFIG_SECRET = 'Qq7Ww6Ee'.repeat(5)

test('cleanup: email, token, personal folder and quoted content go out', () => {
  const t = withoutPersonalData(
    `Falhou para ana.souza@exemplo.com com ${TOKEN} em /Users/anasouza/broto/app.ts e C:\\Users\\Ana\\x.js e /home/ana/y: mensagem "oi Ana, tudo bem?" ao ler 'nome'`,
  )
  expect(t).not.toContain('ana.souza@exemplo.com')
  expect(t).not.toContain('Zz9Yy8Xx')
  expect(t).not.toContain('anasouza')
  expect(t).not.toContain('Users\\Ana')
  expect(t).not.toContain('/home/ana/')
  expect(t).not.toContain('oi Ana')
  expect(t).toContain('/Users/[pessoa]/broto/app.ts')
  expect(t).toContain("'nome'")
  expect(t).toContain('[e-mail]')
})

test('log sums repeats and keeps only the most recent', () => {
  const r = new ErrorLog(2)
  r.register('servidor', new TypeError('a'), 'GET /api/x')
  r.register('servidor', new TypeError('a'), 'GET /api/x')
  r.register('web', { mensagem: 'b' })
  r.register('web', { mensagem: 'c' })
  const l = r.list()
  expect(l.map((e) => e.mensagem)).toEqual(['c', 'b'])
  const s = new ErrorLog()
  s.register('servidor', new TypeError('a'))
  expect(s.register('servidor', new TypeError('a')).vezes).toBe(2)
})

async function boot() {
  const cfg = config({
    OLLAMA_URL: 'http://127.0.0.1:1',
    METRICAS_TOKEN: CONFIG_SECRET,
    SMTP_URL: 'smtp://eu:senhaDoSmtp9@smtp.exemplo.com:587',
  })
  const errors = new ErrorLog()
  const db = new Db()
  const r = createApp({
    config: cfg,
    db,
    cifra: await createCipher('z'.repeat(32)),
    log: createLog('error', 'json', () => {}),
    erros: errors,
  })
  return { ...r, erros: errors, db }
}

async function enter(app: Awaited<ReturnType<typeof boot>>['app'], name = 'Ana') {
  const r = await app.request('/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      nome: name,
      email: `${name.toLowerCase()}@exemplo.com`,
      senha: 'senha-bem-longa-123',
    }),
  })
  const cookie = r.headers.get('set-cookie')?.split(';')[0] ?? ''
  const data = (await r.json()) as { workspaces?: { id: string }[] }
  return { cookie, ws: data.workspaces?.[0]?.id ?? '' }
}

const countError = (app: Awaited<ReturnType<typeof boot>>['app'], ws: string, cookie: string, body: object) =>
  app.request(`/api/w/${ws}/errors`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(body),
  })

test('log separates by workspace: one does not push out the errors of the other', () => {
  const r = new ErrorLog(2)
  r.register('web', { mensagem: 'de A' }, undefined, 'A')
  for (const m of ['b1', 'b2', 'b3']) r.register('web', { mensagem: m }, undefined, 'B')
  r.register('servidor', new Error('sem dono'))
  expect(r.list('A').map((e) => e.mensagem)).toEqual(['de A'])
  expect(r.list('B').map((e) => e.mensagem)).toEqual(['b3', 'b2'])
  expect(r.report('0', 'A').erros.map((e) => e.mensagem)).toEqual(['de A'])
})

test('app counts error only with a session; report only for the owner, without personal data and as an attachment', async () => {
  const { app, encerra, erros } = await boot()
  const { cookie, ws } = await enter(app)
  expect(cookie).toBeTruthy()
  const withoutSession = await countError(app, ws, '', { mensagem: 'x' })
  expect(withoutSession.status).toBe(401)
  expect(erros.list(ws)).toHaveLength(0)

  const ok = await countError(app, ws, cookie, {
    tipo: 'TypeError',
    mensagem: 'falhou para ana@exemplo.com: "texto da conversa"',
    onde: 'conversa',
  })
  expect(ok.status).toBe(200)

  const rel = await app.request(`/api/w/${ws}/errors/report`, { headers: { cookie } })
  encerra()
  expect(rel.status).toBe(200)
  expect(rel.headers.get('content-disposition')).toContain('attachment')
  const body = await rel.text()
  expect(body).not.toContain('ana@exemplo.com')
  expect(body).not.toContain('texto da conversa')
  const j = JSON.parse(body)
  expect(j.erros[0]).toMatchObject({ origem: 'web', tipo: 'TypeError', onde: 'conversa', vezes: 1 })
})

test('owner of another workspace neither sees nor sends errors in the workspace of A', async () => {
  const { app, encerra, erros } = await boot()
  const a = await enter(app, 'Ana')
  const b = await enter(app, 'Beto')
  expect(a.ws).not.toBe(b.ws)
  expect(
    (await countError(app, a.ws, a.cookie, { mensagem: 'error only from A', onde: 'conversa' })).status,
  ).toBe(200)
  erros.register('servidor', new Error('promessa sem dono'), 'promessa')

  // B, dono do próprio workspace, não lê o relatório de A nem escreve nele
  expect((await app.request(`/api/w/${a.ws}/errors/report`, { headers: { cookie: b.cookie } })).status).toBe(
    404,
  )
  expect((await countError(app, a.ws, b.cookie, { mensagem: 'intruso' })).status).toBe(404)

  const relB = await app.request(`/api/w/${b.ws}/errors/report`, { headers: { cookie: b.cookie } })
  const bText = await relB.text()
  expect(relB.status).toBe(200)
  expect(bText).not.toContain('error only from A')
  expect(bText).not.toContain('promessa sem dono')
  expect(JSON.parse(bText).erros).toHaveLength(0)

  const relA = await app.request(`/api/w/${a.ws}/errors/report`, { headers: { cookie: a.cookie } })
  const already = JSON.parse(await relA.text())
  encerra()
  expect(already.erros.map((e: { mensagem: string }) => e.mensagem)).toEqual(['error only from A'])
})

test('each account sends at most 30 errors per minute', async () => {
  const { app, encerra, erros } = await boot()
  const { cookie, ws } = await enter(app)
  for (let i = 0; i < 30; i++)
    expect((await countError(app, ws, cookie, { mensagem: `e${i}` })).status).toBe(200)
  const passed = await countError(app, ws, cookie, { mensagem: 'demais' })
  encerra()
  expect(passed.status).toBe(429)
  expect(passed.headers.get('retry-after')).toBeTruthy()
  expect(erros.list(ws).map((e) => e.mensagem)).not.toContain('demais')
})

test('without room for more workspaces, the one idle for longest goes out', () => {
  const r = new ErrorLog(100, 2)
  r.register('web', { mensagem: 'a1' }, undefined, 'A')
  r.register('web', { mensagem: 'b1' }, undefined, 'B')
  r.register('web', { mensagem: 'a2' }, undefined, 'A')
  r.register('web', { mensagem: 'c1' }, undefined, 'C')
  expect(r.list('B')).toHaveLength(0)
  expect(r.list('A').map((e) => e.mensagem)).toEqual(['a2', 'a1'])
  expect(r.list('C').map((e) => e.mensagem)).toEqual(['c1'])
})

test('500 error on a workspace route goes into that workspace log, not the server one', async () => {
  const errors = new ErrorLog()
  const previews = {
    preview: async () => {
      throw new Error('broke in the preview')
    },
  } as unknown as LinkPreviews
  const r = createApp({
    config: config({ OLLAMA_URL: 'http://127.0.0.1:1' }),
    db: new Db(),
    cifra: await createCipher('z'.repeat(32)),
    log: createLog('error', 'json', () => {}),
    erros: errors,
    previas: previews,
  })
  const { cookie, ws } = await enter(r.app)
  const response = await r.app.request(`/api/w/${ws}/preview?url=https://exemplo.com`, {
    headers: { cookie },
  })
  r.encerra()
  expect(response.status).toBe(500)
  expect(errors.list(ws)).toHaveLength(1)
  expect(errors.list(ws)[0]).toMatchObject({ origem: 'servidor', mensagem: 'broke in the preview' })
  expect(errors.list()).toHaveLength(0)
})

test('the report carries the health and the configuration without secrets', async () => {
  const { app, encerra } = await boot()
  const { cookie, ws } = await enter(app)
  const rel = await app.request(`/api/w/${ws}/errors/report`, { headers: { cookie } })
  encerra()
  const body = await rel.text()
  expect(body).not.toContain(CONFIG_SECRET)
  expect(body).not.toContain('senhaDoSmtp9')
  const j = JSON.parse(body)
  expect(j.configuracao.METRICAS_TOKEN).toBe('[definido]')
  expect(j.configuracao.SMTP_URL).toContain('smtp.exemplo.com')
  expect(j.configuracao.LOG_NIVEL).toBe('info')
  expect(j.saude.linhas.map((l: { id: string }) => l.id)).toContain('versao')
})

test('only the server owner gets the configuration; another workspace owner gets errors and health', async () => {
  const { app, encerra } = await boot()
  await enter(app, 'Ana')
  const b = await enter(app, 'Beto')
  await countError(app, b.ws, b.cookie, { mensagem: 'erro do Beto' })
  const rel = await app.request(`/api/w/${b.ws}/errors/report`, { headers: { cookie: b.cookie } })
  encerra()
  expect(rel.status).toBe(200)
  const j = JSON.parse(await rel.text())
  expect(j).not.toHaveProperty('configuracao')
  expect(j.erros).toHaveLength(1)
  expect(j.saude.linhas.length).toBeGreaterThan(0)
})

test('the screen of an error does not keep the invite token', async () => {
  const { app, encerra, erros } = await boot()
  const { cookie, ws } = await enter(app)
  await countError(app, ws, cookie, { mensagem: 'x', onde: '/convite/tokencurto' })
  encerra()
  expect(erros.list(ws)[0]?.onde).toBe('/convite/[oculto]')
})

test('health lines in the report carry no personal folder', async () => {
  const { app, encerra, db } = await boot()
  const { cookie, ws } = await enter(app)
  registerCopy(db, '/Users/anasouza/broto/copias/broto.db')
  const m = db.createMachine({ workspaceId: ws, nome: 'Mesa', tipo: 'connected' }, 'h')
  db.updateMachine(m.id, { estado: 'error', erro: `refused ${TOKEN}` })
  const rel = await app.request(`/api/w/${ws}/errors/report`, { headers: { cookie } })
  const text = await rel.text()
  encerra()
  expect(text).toContain('/Users/[pessoa]/broto/copias')
  expect(text).not.toContain('anasouza')
  expect(text).toContain('refused')
  expect(text).not.toContain('Zz9Yy8Xx')
})
