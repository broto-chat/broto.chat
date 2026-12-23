import { expect, test } from 'bun:test'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { criaApp } from './app'
import { criaCifra } from './cifra'
import { criaLog, RegistroErros, semDadosPessoais } from './observabilidade'
import type { PreviasDeLink } from './previaLink'

const TOKEN = `brt_${'Zz9Yy8Xx'.repeat(5)}`
const SEGREDO_DA_CONFIG = 'Qq7Ww6Ee'.repeat(5)

test('cleanup: email, token, personal folder and quoted content go out', () => {
  const t = semDadosPessoais(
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
  const r = new RegistroErros(2)
  r.registra('servidor', new TypeError('a'), 'GET /api/x')
  r.registra('servidor', new TypeError('a'), 'GET /api/x')
  r.registra('web', { mensagem: 'b' })
  r.registra('web', { mensagem: 'c' })
  const l = r.lista()
  expect(l.map((e) => e.mensagem)).toEqual(['c', 'b'])
  const s = new RegistroErros()
  s.registra('servidor', new TypeError('a'))
  expect(s.registra('servidor', new TypeError('a')).vezes).toBe(2)
})

async function sobe() {
  const cfg = config({
    OLLAMA_URL: 'http://127.0.0.1:1',
    METRICAS_TOKEN: SEGREDO_DA_CONFIG,
    SMTP_URL: 'smtp://eu:senhaDoSmtp9@smtp.exemplo.com:587',
  })
  const erros = new RegistroErros()
  const r = criaApp({
    config: cfg,
    db: new Banco(),
    cifra: await criaCifra('z'.repeat(32)),
    log: criaLog('error', 'json', () => {}),
    erros,
  })
  return { ...r, erros }
}

async function entra(app: Awaited<ReturnType<typeof sobe>>['app'], nome = 'Ana') {
  const r = await app.request('/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      nome,
      email: `${nome.toLowerCase()}@exemplo.com`,
      senha: 'senha-bem-longa-123',
    }),
  })
  const cookie = r.headers.get('set-cookie')?.split(';')[0] ?? ''
  const dados = (await r.json()) as { workspaces?: { id: string }[] }
  return { cookie, ws: dados.workspaces?.[0]?.id ?? '' }
}

const contaErro = (app: Awaited<ReturnType<typeof sobe>>['app'], ws: string, cookie: string, corpo: object) =>
  app.request(`/api/w/${ws}/errors`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(corpo),
  })

test('log separates by workspace: one does not push out the errors of the other', () => {
  const r = new RegistroErros(2)
  r.registra('web', { mensagem: 'de A' }, undefined, 'A')
  for (const m of ['b1', 'b2', 'b3']) r.registra('web', { mensagem: m }, undefined, 'B')
  r.registra('servidor', new Error('sem dono'))
  expect(r.lista('A').map((e) => e.mensagem)).toEqual(['de A'])
  expect(r.lista('B').map((e) => e.mensagem)).toEqual(['b3', 'b2'])
  expect(r.relatorio('0', 'A').erros.map((e) => e.mensagem)).toEqual(['de A'])
})

test('app counts error only with a session; report only for the owner, without personal data and as an attachment', async () => {
  const { app, encerra, erros } = await sobe()
  const { cookie, ws } = await entra(app)
  expect(cookie).toBeTruthy()
  const semSessao = await contaErro(app, ws, '', { mensagem: 'x' })
  expect(semSessao.status).toBe(401)
  expect(erros.lista(ws)).toHaveLength(0)

  const ok = await contaErro(app, ws, cookie, {
    tipo: 'TypeError',
    mensagem: 'falhou para ana@exemplo.com: "texto da conversa"',
    onde: 'conversa',
  })
  expect(ok.status).toBe(200)

  const rel = await app.request(`/api/w/${ws}/errors/report`, { headers: { cookie } })
  encerra()
  expect(rel.status).toBe(200)
  expect(rel.headers.get('content-disposition')).toContain('attachment')
  const corpo = await rel.text()
  expect(corpo).not.toContain('ana@exemplo.com')
  expect(corpo).not.toContain('texto da conversa')
  const j = JSON.parse(corpo)
  expect(j.erros[0]).toMatchObject({ origem: 'web', tipo: 'TypeError', onde: 'conversa', vezes: 1 })
})

test('owner of another workspace neither sees nor sends errors in the workspace of A', async () => {
  const { app, encerra, erros } = await sobe()
  const a = await entra(app, 'Ana')
  const b = await entra(app, 'Beto')
  expect(a.ws).not.toBe(b.ws)
  expect(
    (await contaErro(app, a.ws, a.cookie, { mensagem: 'error only from A', onde: 'conversa' })).status,
  ).toBe(200)
  erros.registra('servidor', new Error('promessa sem dono'), 'promessa')

  // B, dono do próprio workspace, não lê o relatório de A nem escreve nele
  expect((await app.request(`/api/w/${a.ws}/errors/report`, { headers: { cookie: b.cookie } })).status).toBe(
    404,
  )
  expect((await contaErro(app, a.ws, b.cookie, { mensagem: 'intruso' })).status).toBe(404)

  const relB = await app.request(`/api/w/${b.ws}/errors/report`, { headers: { cookie: b.cookie } })
  const textoB = await relB.text()
  expect(relB.status).toBe(200)
  expect(textoB).not.toContain('error only from A')
  expect(textoB).not.toContain('promessa sem dono')
  expect(JSON.parse(textoB).erros).toHaveLength(0)

  const relA = await app.request(`/api/w/${a.ws}/errors/report`, { headers: { cookie: a.cookie } })
  const ja = JSON.parse(await relA.text())
  encerra()
  expect(ja.erros.map((e: { mensagem: string }) => e.mensagem)).toEqual(['error only from A'])
})

test('each account sends at most 30 errors per minute', async () => {
  const { app, encerra, erros } = await sobe()
  const { cookie, ws } = await entra(app)
  for (let i = 0; i < 30; i++)
    expect((await contaErro(app, ws, cookie, { mensagem: `e${i}` })).status).toBe(200)
  const passou = await contaErro(app, ws, cookie, { mensagem: 'demais' })
  encerra()
  expect(passou.status).toBe(429)
  expect(passou.headers.get('retry-after')).toBeTruthy()
  expect(erros.lista(ws).map((e) => e.mensagem)).not.toContain('demais')
})

test('without room for more workspaces, the one idle for longest goes out', () => {
  const r = new RegistroErros(100, 2)
  r.registra('web', { mensagem: 'a1' }, undefined, 'A')
  r.registra('web', { mensagem: 'b1' }, undefined, 'B')
  r.registra('web', { mensagem: 'a2' }, undefined, 'A')
  r.registra('web', { mensagem: 'c1' }, undefined, 'C')
  expect(r.lista('B')).toHaveLength(0)
  expect(r.lista('A').map((e) => e.mensagem)).toEqual(['a2', 'a1'])
  expect(r.lista('C').map((e) => e.mensagem)).toEqual(['c1'])
})

test('500 error on a workspace route goes into that workspace log, not the server one', async () => {
  const erros = new RegistroErros()
  const previas = {
    previa: async () => {
      throw new Error('broke in the preview')
    },
  } as unknown as PreviasDeLink
  const r = criaApp({
    config: config({ OLLAMA_URL: 'http://127.0.0.1:1' }),
    db: new Banco(),
    cifra: await criaCifra('z'.repeat(32)),
    log: criaLog('error', 'json', () => {}),
    erros,
    previas,
  })
  const { cookie, ws } = await entra(r.app)
  const resposta = await r.app.request(`/api/w/${ws}/preview?url=https://exemplo.com`, {
    headers: { cookie },
  })
  r.encerra()
  expect(resposta.status).toBe(500)
  expect(erros.lista(ws)).toHaveLength(1)
  expect(erros.lista(ws)[0]).toMatchObject({ origem: 'servidor', mensagem: 'broke in the preview' })
  expect(erros.lista()).toHaveLength(0)
})

test('relatório traz a saúde e a configuração sem segredos', async () => {
  const { app, encerra } = await sobe()
  const { cookie, ws } = await entra(app)
  const rel = await app.request(`/api/w/${ws}/erros/relatorio`, { headers: { cookie } })
  encerra()
  const corpo = await rel.text()
  expect(corpo).not.toContain(SEGREDO_DA_CONFIG)
  expect(corpo).not.toContain('senhaDoSmtp9')
  const j = JSON.parse(corpo)
  expect(j.configuracao.METRICAS_TOKEN).toBe('[definido]')
  expect(j.configuracao.SMTP_URL).toContain('smtp.exemplo.com')
  expect(j.configuracao.LOG_NIVEL).toBe('info')
  expect(j.saude.linhas.map((l: { id: string }) => l.id)).toContain('versao')
})
