import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { checkTotp, newTotpSecret, totpCode, totpStep } from './auth'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-conta-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof createApp>
const database = new Db()

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('y'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

/** Um navegador: guarda o próprio cookie. */
const browser = () => {
  let cookie = ''
  return async (
    method: string,
    path: string,
    body?: unknown,
    extra: Record<string, string> = {},
  ): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(path, {
      method: method,
      headers: {
        'content-type': 'application/json',
        cookie,
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14) Chrome/140',
        ...extra,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const type = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: type.includes('json') ? await r.json() : await r.text() }
  }
}

const owner = browser()
const caio = browser()
let ws = ''

describe('account, invites and preferences', () => {
  test('TOTP checks the current code and the neighbor', () => {
    const s = newTotpSecret()
    const t = 1_700_000_000_000
    expect(checkTotp(s, totpCode(s, t), t)).toBe(true)
    expect(checkTotp(s, totpCode(s, t - 30_000), t)).toBe(true)
    expect(checkTotp(s, totpCode(s, t - 120_000), t)).toBe(false)
  })

  test('TOTP refuses an already used step and a code outside the format', () => {
    const s = newTotpSecret()
    const t = 1_700_000_000_000
    const now = Math.floor(t / 30_000)
    expect(totpStep(s, totpCode(s, t), t)).toBe(now)
    expect(totpStep(s, totpCode(s, t), t, now)).toBeNull()
    expect(totpStep(s, totpCode(s, t + 30_000), t, now)).toBe(now + 1)
    expect(totpStep(s, totpCode(s, t - 30_000), t, now)).toBeNull()
    expect(totpStep(s, 'abcdef', t)).toBeNull()
  })

  test('TOTP matches the RFC 6238 vector (SHA-1)', () => {
    // segredo "12345678901234567890" em base32
    const s = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
    expect(totpCode(s, 59_000)).toBe('287082')
    expect(totpCode(s, 1_111_111_109_000)).toBe('081804')
  })

  test('signup, profile and language', async () => {
    const r = await owner('POST', '/api/account/signup', {
      nome: 'Rita Lopes',
      email: 'rita@ex.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const p = await owner('PATCH', '/api/account', { nome: 'Rita L.', idioma: 'en' })
    expect(p.dados.nome).toBe('Rita L.')
    expect(p.dados.idioma).toBe('en')
    expect((await owner('PATCH', '/api/account', { foto: 'data:text/html;base64,x' })).status).toBe(400)
    expect((await owner('PATCH', '/api/account', { foto: 'icone:estrela:bleu' })).dados.foto).toBe(
      'icone:estrela:bleu',
    )
    expect((await owner('PATCH', '/api/account', { foto: 'icone:<svg>:bleu' })).status).toBe(400)
  })

  test('sessions list the browser and a personal token gets in through the API', async () => {
    const s = await owner('GET', '/api/account/sessions')
    expect(s.dados[0].nome).toBe('Chrome no macOS')
    expect(s.dados[0].atual).toBe(true)
    const t = await owner('POST', '/api/account/tokens', { nome: 'CLI do notebook' })
    expect(t.dados.token).toMatch(/^brt_/)
    expect(t.dados.urlInsegura).toBe(false)
    const anonimo = browser()
    const r = await anonimo('GET', `/api/w/${ws}`, undefined, { authorization: `Bearer ${t.dados.token}` })
    expect(r.status).toBe(200)
    const list = await owner('GET', '/api/account/sessions')
    const tk = list.dados.find((x: Json) => x.tipo === 'token')
    expect(tk.nome).toBe('CLI do notebook')
    await owner('DELETE', `/api/account/sessions/${tk.id}`)
    expect(
      (await anonimo('GET', `/api/w/${ws}`, undefined, { authorization: `Bearer ${t.dados.token}` })).status,
    ).toBe(401)
  })

  test('two factors: turns on, asks for the code on sign-in, turns off with password and code', async () => {
    const i = await owner('POST', '/api/account/two-factor/start')
    expect(i.dados.link).toContain('otpauth://totp/')
    expect(
      (await owner('POST', '/api/account/two-factor/enable', { segredo: i.dados.segredo, codigo: '000000' }))
        .status,
    ).toBe(400)
    // cada passo vale uma vez: liga com o anterior, entra com o atual, desliga com o seguinte
    const ok = await owner('POST', '/api/account/two-factor/enable', {
      segredo: i.dados.segredo,
      codigo: totpCode(i.dados.segredo, Date.now() - 30_000),
    })
    expect(ok.dados.doisFatores).toBe(true)
    // com 2FA ligado, a sessão sozinha não troca o autenticador
    const before = await owner('GET', '/api/account')
    const swap = await owner('POST', '/api/account/two-factor/enable', {
      segredo: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
      codigo: totpCode('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'),
    })
    expect(swap.status).toBe(409)
    expect((await owner('GET', '/api/account')).dados.pessoa.doisFatores).toBe(
      before.dados.pessoa.doisFatores,
    )
    // um código só, para o passo não virar entre o entrar e o repetir (máquina lenta)
    const now = totpCode(i.dados.segredo)
    const other = browser()
    const without = await other('POST', '/api/account/sign-in', { email: 'rita@ex.com', senha: '12345678' })
    expect(without.status).toBe(401)
    expect(without.dados.precisaCodigo).toBe(true)
    const using = await other('POST', '/api/account/sign-in', {
      email: 'rita@ex.com',
      senha: '12345678',
      codigo: now,
    })
    expect(using.status).toBe(200)
    // o mesmo código não entra de novo (RFC 6238, 5.2)
    const repetido = await browser()('POST', '/api/account/sign-in', {
      email: 'rita@ex.com',
      senha: '12345678',
      codigo: now,
    })
    expect(repetido.status).toBe(401)
    expect(repetido.dados.precisaCodigo).toBe(true)
    expect((await owner('POST', '/api/account/two-factor/disable', { senha: 'errada00' })).status).toBe(403)
    // só a senha não desliga
    const passwordOnly = await owner('POST', '/api/account/two-factor/disable', { senha: '12345678' })
    expect(passwordOnly.status).toBe(401)
    expect(passwordOnly.dados.precisaCodigo).toBe(true)
    expect(
      (await owner('POST', '/api/account/two-factor/disable', { senha: '12345678', codigo: '000000' }))
        .status,
    ).toBe(401)
    // trocar a senha com 2FA ligado também pede o código
    const passwordWithoutCode = await owner('POST', '/api/account/password', {
      atual: '12345678',
      nova: 'novasenha1',
    })
    expect(passwordWithoutCode.status).toBe(401)
    expect(passwordWithoutCode.dados.precisaCodigo).toBe(true)
    const off = await owner('POST', '/api/account/two-factor/disable', {
      senha: '12345678',
      codigo: totpCode(i.dados.segredo, Date.now() + 30_000),
    })
    expect(off.status).toBe(200)
    expect(off.dados.doisFatores).toBe(false)
  })

  test('changing the password closes the other sessions', async () => {
    const other = browser()
    await other('POST', '/api/account/sign-in', { email: 'rita@ex.com', senha: '12345678' })
    expect((await other('GET', '/api/account')).dados.pessoa).not.toBeNull()
    expect((await owner('POST', '/api/account/password', { atual: 'x', nova: 'novasenha1' })).status).toBe(
      403,
    )
    expect(
      (await owner('POST', '/api/account/password', { atual: '12345678', nova: 'novasenha1' })).status,
    ).toBe(200)
    expect((await other('GET', '/api/account')).dados.pessoa).toBeNull()
    expect((await owner('GET', '/api/account')).dados.pessoa).not.toBeNull()
  })

  test('changing the password keeps tokens and says how many; deletes when the person asks', async () => {
    await owner('POST', '/api/account/tokens', { nome: 'script' })
    const stays = await owner('POST', '/api/account/password', { atual: 'novasenha1', nova: 'novasenha2' })
    expect(stays.status).toBe(200)
    expect(stays.dados.tokensMantidos).toBeGreaterThan(0)
    expect(stays.dados.tokensApagados).toBe(0)
    const exit = await owner('POST', '/api/account/password', {
      atual: 'novasenha2',
      nova: 'novasenha1',
      apagarTokens: true,
    })
    expect(exit.dados.tokensApagados).toBeGreaterThan(0)
    expect(exit.dados.tokensMantidos).toBe(0)
  })

  test('invite: public link, signup joins the team, role and leaving', async () => {
    const cv = await owner('POST', `/api/w/${ws}/invites`, { email: 'caio@ex.com', cargo: 'membro' })
    expect(cv.status).toBe(201)
    expect(cv.dados.enviado).toBe(false)
    const token = cv.dados.link.split('/convite/')[1]
    const info = await caio('GET', `/api/invite/${token}`)
    expect(info.dados.email).toBe('caio@ex.com')
    const r = await caio('POST', '/api/account/signup', {
      nome: 'Caio',
      email: 'caio@ex.com',
      senha: '12345678',
      convite: token,
    })
    expect(r.dados.workspaces.map((w: Json) => w.id)).toEqual([ws])
    expect((await caio('GET', `/api/invite/${token}`)).status).toBe(404)
    const caioId = r.dados.pessoa.id
    // membro não convida nem muda papel
    expect((await caio('POST', `/api/w/${ws}/invites`, { email: 'z@ex.com' })).status).toBe(403)
    expect((await owner('PATCH', `/api/w/${ws}/members/${caioId}`, { cargo: 'admin' })).status).toBe(200)
    // a única dona não pode deixar de ser dona
    const eu = (await owner('GET', '/api/account')).dados.pessoa.id
    expect((await owner('PATCH', `/api/w/${ws}/members/${eu}`, { cargo: 'membro' })).status).toBe(409)
    expect((await caio('DELETE', `/api/w/${ws}/members/${caioId}`)).status).toBe(200)
    expect((await caio('GET', `/api/w/${ws}`)).status).toBe(404)
  })

  test('preferences per person', async () => {
    const p = (await owner('GET', `/api/w/${ws}/preferences`)).dados
    expect(p.notificacoes.tipos.aprovacoes).toBe(true)
    p.conversas.fixadas = ['x1']
    p.notificacoes.silencio = { de: '22:00', ate: '08:00' }
    await owner('PUT', `/api/w/${ws}/preferences`, p)
    const again = (await owner('GET', `/api/w/${ws}/preferences`)).dados
    expect(again.conversas.fixadas).toEqual(['x1'])
    expect(again.notificacoes.silencio.de).toBe('22:00')
  })

  test('paused agent does not reply; duplicating copies the way', async () => {
    const panel = (await owner('GET', `/api/w/${ws}`)).dados
    const seiva = panel.agentes[0]
    await owner('PATCH', `/api/w/${ws}/agents/${seiva.id}`, { pausado: true, sitesLiberados: ['github.com'] })
    const conversation = panel.conversas.find((c: Json) => c.agenteId === seiva.id)
    await owner('POST', `/api/w/${ws}/conversations/${conversation.id}/messages`, { texto: 'oi' })
    await app.motor.idle()
    const ex = (await owner('GET', `/api/w/${ws}/runs`)).dados[0]
    expect(ex.estado).toBe('failed')
    expect(ex.erro).toContain('paused')
    const d = await owner('POST', `/api/w/${ws}/agents/${seiva.id}/duplicate`)
    expect(d.dados.agente.nome).toBe('Seiva 2')
    expect(d.dados.agente.sitesLiberados).toEqual(['github.com'])
    expect(d.dados.agente.pausado).toBe(false)
  })

  test('instruction versions come from the audit', async () => {
    const seiva = (await owner('GET', `/api/w/${ws}`)).dados.agentes[0]
    await owner('PATCH', `/api/w/${ws}/agents/${seiva.id}`, { instrucoes: 'Seja breve.' })
    const v = (await owner('GET', `/api/w/${ws}/agents/${seiva.id}/versions`)).dados
    expect(v[0].instrucoes).toContain('Help with whatever is needed')
  })

  test('task with due date, priority, comment and file', async () => {
    const t = (
      await owner('POST', `/api/w/${ws}/tasks`, {
        titulo: 'Fechar o beta',
        prazo: Date.now() + 86_400_000,
        prioridade: 'high',
      })
    ).dados
    expect(t.prioridade).toBe('high')
    const c = (await owner('POST', `/api/w/${ws}/tasks/${t.id}/comments`, { texto: 'falta o celular' })).dados
    expect(c.comentarios[0].texto).toBe('falta o celular')
    await owner('PATCH', `/api/w/${ws}/tasks/${t.id}`, { estado: 'done' })
    await owner('POST', `/api/w/${ws}/tasks/archive-done`)
    expect((await owner('GET', `/api/w/${ws}/tasks`)).dados[0].arquivada).toBe(true)
  })

  test('task and routine accept the old Portuguese values and reply in English', async () => {
    const seiva = (await owner('GET', `/api/w/${ws}`)).dados.agentes[0]
    const t = (await owner('POST', `/api/w/${ws}/tasks`, { titulo: 'Valores antigos', prioridade: 'alta' }))
      .dados
    expect(t.prioridade).toBe('high')
    expect(t.estado).toBe('todo')
    const done = (
      await owner('PATCH', `/api/w/${ws}/tasks/${t.id}`, { estado: 'feita', prioridade: 'baixa' })
    ).dados
    expect(done.estado).toBe('done')
    expect(done.prioridade).toBe('low')
    const bad = await owner('PATCH', `/api/w/${ws}/tasks/${t.id}`, { estado: 'pronta' })
    expect(bad.status).toBe(400)
    const r = (
      await owner('POST', `/api/w/${ws}/routines`, {
        agenteId: seiva.id,
        nome: 'Antiga',
        gatilho: 'agenda',
        quando: '0 9 * * 1-5',
        instrucao: 'Dizer bom dia',
      })
    ).dados
    expect(r.gatilho).toBe('schedule')
    const fresh = (
      await owner('POST', `/api/w/${ws}/routines`, {
        agenteId: seiva.id,
        nome: 'Nova',
        quando: '0 9 * * 1-5',
        instrucao: 'Dizer bom dia',
      })
    ).dados
    expect(fresh.gatilho).toBe('schedule')
  })

  test('vault: expiry, scope without overwriting and history', async () => {
    const seiva = (await owner('GET', `/api/w/${ws}`)).dados.agentes[0]
    const it = (
      await owner('POST', `/api/w/${ws}/vault`, {
        tipo: 'chave',
        nome: 'API_X',
        valor: 'segredo',
        agentes: [seiva.id],
      })
    ).dados
    await owner('PATCH', `/api/w/${ws}/vault/${it.id}`, { expiraEm: Date.now() + 1000 })
    const after = (await owner('GET', `/api/w/${ws}/vault`)).dados.find((x: Json) => x.id === it.id)
    expect(after.agentes).toEqual([seiva.id])
    expect(after.expiraEm).toBeGreaterThan(0)
    const h = (await owner('GET', `/api/w/${ws}/vault/${it.id}/history`)).dados
    expect(h.map((e: Json) => e.tipo)).toEqual(['cofre.alterado', 'cofre.criado'])
  })

  test('workspace cap and own prices', async () => {
    const w = await owner('PATCH', `/api/w/${ws}`, {
      ajustes: { tetoMensal: 50, precos: { 'modelo-x': { entrada: 1, saida: 2 } } },
    })
    expect(w.dados.ajustes.tetoMensal).toBe(50)
    expect(w.dados.ajustes.precos['modelo-x'].saida).toBe(2)
  })

  test('audit filters by person and period', async () => {
    const eu = (await owner('GET', '/api/account')).dados.pessoa.id
    const everything = (await owner('GET', `/api/w/${ws}/audit?ator=${eu}`)).dados
    expect(everything.length).toBeGreaterThan(3)
    expect(everything.every((e: Json) => e.atorId === eu)).toBe(true)
    expect((await owner('GET', `/api/w/${ws}/audit?desde=${Date.now() + 60_000}`)).dados).toEqual([])
  })

  test('export and delete the workspace', async () => {
    const x = await owner('GET', `/api/w/${ws}/export`)
    expect(x.dados.formato).toBe('broto.chat/1')
    expect(x.dados.cofre[0].valor).toBeUndefined()
    const fresh = (await owner('POST', '/api/workspaces', { nome: 'Outro time' })).dados
    expect((await owner('DELETE', `/api/w/${fresh.id}`, { confirma: 'errado' })).status).toBe(400)
    expect((await owner('DELETE', `/api/w/${fresh.id}`, { confirma: 'Outro time' })).status).toBe(200)
    expect((await owner('GET', `/api/w/${fresh.id}`)).status).toBe(404)
  })
})
