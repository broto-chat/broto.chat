import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { codigoTotp, confereTotp, novoSegredoTotp, passoTotp } from './auth'
import { criaCifra } from './cifra'

const dir = pastaTemporaria('broto-conta-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof criaApp>
const banco = new Banco()

beforeAll(async () => {
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('y'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

/** Um navegador: guarda o próprio cookie. */
const navegador = () => {
  let cookie = ''
  return async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
    extra: Record<string, string> = {},
  ): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: {
        'content-type': 'application/json',
        cookie,
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14) Chrome/140',
        ...extra,
      },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const tipo = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: tipo.includes('json') ? await r.json() : await r.text() }
  }
}

const dona = navegador()
const caio = navegador()
let ws = ''

describe('account, invites and preferences', () => {
  test('TOTP checks the current code and the neighbor', () => {
    const s = novoSegredoTotp()
    const t = 1_700_000_000_000
    expect(confereTotp(s, codigoTotp(s, t), t)).toBe(true)
    expect(confereTotp(s, codigoTotp(s, t - 30_000), t)).toBe(true)
    expect(confereTotp(s, codigoTotp(s, t - 120_000), t)).toBe(false)
  })

  test('TOTP refuses an already used step and a code outside the format', () => {
    const s = novoSegredoTotp()
    const t = 1_700_000_000_000
    const agora = Math.floor(t / 30_000)
    expect(passoTotp(s, codigoTotp(s, t), t)).toBe(agora)
    expect(passoTotp(s, codigoTotp(s, t), t, agora)).toBeNull()
    expect(passoTotp(s, codigoTotp(s, t + 30_000), t, agora)).toBe(agora + 1)
    expect(passoTotp(s, codigoTotp(s, t - 30_000), t, agora)).toBeNull()
    expect(passoTotp(s, 'abcdef', t)).toBeNull()
  })

  test('TOTP matches the RFC 6238 vector (SHA-1)', () => {
    // segredo "12345678901234567890" em base32
    const s = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
    expect(codigoTotp(s, 59_000)).toBe('287082')
    expect(codigoTotp(s, 1_111_111_109_000)).toBe('081804')
  })

  test('signup, profile and language', async () => {
    const r = await dona('POST', '/api/account/signup', {
      nome: 'Rita Lopes',
      email: 'rita@ex.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const p = await dona('PATCH', '/api/account', { nome: 'Rita L.', idioma: 'en' })
    expect(p.dados.nome).toBe('Rita L.')
    expect(p.dados.idioma).toBe('en')
    expect((await dona('PATCH', '/api/account', { foto: 'data:text/html;base64,x' })).status).toBe(400)
    expect((await dona('PATCH', '/api/account', { foto: 'icone:estrela:bleu' })).dados.foto).toBe(
      'icone:estrela:bleu',
    )
    expect((await dona('PATCH', '/api/account', { foto: 'icone:<svg>:bleu' })).status).toBe(400)
  })

  test('sessions list the browser and a personal token gets in through the API', async () => {
    const s = await dona('GET', '/api/account/sessions')
    expect(s.dados[0].nome).toBe('Chrome no macOS')
    expect(s.dados[0].atual).toBe(true)
    const t = await dona('POST', '/api/account/tokens', { nome: 'CLI do notebook' })
    expect(t.dados.token).toMatch(/^brt_/)
    expect(t.dados.urlInsegura).toBe(false)
    const anonimo = navegador()
    const r = await anonimo('GET', `/api/w/${ws}`, undefined, { authorization: `Bearer ${t.dados.token}` })
    expect(r.status).toBe(200)
    const lista = await dona('GET', '/api/account/sessions')
    const tk = lista.dados.find((x: Json) => x.tipo === 'token')
    expect(tk.nome).toBe('CLI do notebook')
    await dona('DELETE', `/api/account/sessions/${tk.id}`)
    expect(
      (await anonimo('GET', `/api/w/${ws}`, undefined, { authorization: `Bearer ${t.dados.token}` })).status,
    ).toBe(401)
  })

  test('two factors: turns on, asks for the code on sign-in, turns off with password and code', async () => {
    const i = await dona('POST', '/api/account/two-factor/start')
    expect(i.dados.link).toContain('otpauth://totp/')
    expect(
      (await dona('POST', '/api/account/two-factor/enable', { segredo: i.dados.segredo, codigo: '000000' }))
        .status,
    ).toBe(400)
    // cada passo vale uma vez: liga com o anterior, entra com o atual, desliga com o seguinte
    const ok = await dona('POST', '/api/account/two-factor/enable', {
      segredo: i.dados.segredo,
      codigo: codigoTotp(i.dados.segredo, Date.now() - 30_000),
    })
    expect(ok.dados.doisFatores).toBe(true)
    // com 2FA ligado, a sessão sozinha não troca o autenticador
    const antes = await dona('GET', '/api/account')
    const troca = await dona('POST', '/api/account/two-factor/enable', {
      segredo: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
      codigo: codigoTotp('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'),
    })
    expect(troca.status).toBe(409)
    expect((await dona('GET', '/api/account')).dados.pessoa.doisFatores).toBe(antes.dados.pessoa.doisFatores)
    // um código só, para o passo não virar entre o entrar e o repetir (máquina lenta)
    const agora = codigoTotp(i.dados.segredo)
    const outro = navegador()
    const sem = await outro('POST', '/api/account/sign-in', { email: 'rita@ex.com', senha: '12345678' })
    expect(sem.status).toBe(401)
    expect(sem.dados.precisaCodigo).toBe(true)
    const com = await outro('POST', '/api/account/sign-in', {
      email: 'rita@ex.com',
      senha: '12345678',
      codigo: agora,
    })
    expect(com.status).toBe(200)
    // o mesmo código não entra de novo (RFC 6238, 5.2)
    const repetido = await navegador()('POST', '/api/account/sign-in', {
      email: 'rita@ex.com',
      senha: '12345678',
      codigo: agora,
    })
    expect(repetido.status).toBe(401)
    expect(repetido.dados.precisaCodigo).toBe(true)
    expect((await dona('POST', '/api/account/two-factor/disable', { senha: 'errada00' })).status).toBe(403)
    // só a senha não desliga
    const soSenha = await dona('POST', '/api/account/two-factor/disable', { senha: '12345678' })
    expect(soSenha.status).toBe(401)
    expect(soSenha.dados.precisaCodigo).toBe(true)
    expect(
      (await dona('POST', '/api/account/two-factor/disable', { senha: '12345678', codigo: '000000' })).status,
    ).toBe(401)
    // trocar a senha com 2FA ligado também pede o código
    const senhaSemCodigo = await dona('POST', '/api/account/password', {
      atual: '12345678',
      nova: 'novasenha1',
    })
    expect(senhaSemCodigo.status).toBe(401)
    expect(senhaSemCodigo.dados.precisaCodigo).toBe(true)
    const off = await dona('POST', '/api/account/two-factor/disable', {
      senha: '12345678',
      codigo: codigoTotp(i.dados.segredo, Date.now() + 30_000),
    })
    expect(off.status).toBe(200)
    expect(off.dados.doisFatores).toBe(false)
  })

  test('changing the password closes the other sessions', async () => {
    const outro = navegador()
    await outro('POST', '/api/account/sign-in', { email: 'rita@ex.com', senha: '12345678' })
    expect((await outro('GET', '/api/account')).dados.pessoa).not.toBeNull()
    expect((await dona('POST', '/api/account/password', { atual: 'x', nova: 'novasenha1' })).status).toBe(403)
    expect(
      (await dona('POST', '/api/account/password', { atual: '12345678', nova: 'novasenha1' })).status,
    ).toBe(200)
    expect((await outro('GET', '/api/account')).dados.pessoa).toBeNull()
    expect((await dona('GET', '/api/account')).dados.pessoa).not.toBeNull()
  })

  test('changing the password keeps tokens and says how many; deletes when the person asks', async () => {
    await dona('POST', '/api/account/tokens', { nome: 'script' })
    const fica = await dona('POST', '/api/account/password', { atual: 'novasenha1', nova: 'novasenha2' })
    expect(fica.status).toBe(200)
    expect(fica.dados.tokensMantidos).toBeGreaterThan(0)
    expect(fica.dados.tokensApagados).toBe(0)
    const sai = await dona('POST', '/api/account/password', {
      atual: 'novasenha2',
      nova: 'novasenha1',
      apagarTokens: true,
    })
    expect(sai.dados.tokensApagados).toBeGreaterThan(0)
    expect(sai.dados.tokensMantidos).toBe(0)
  })

  test('invite: public link, signup joins the team, role and leaving', async () => {
    const cv = await dona('POST', `/api/w/${ws}/invites`, { email: 'caio@ex.com', cargo: 'membro' })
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
    expect((await dona('PATCH', `/api/w/${ws}/members/${caioId}`, { cargo: 'admin' })).status).toBe(200)
    // a única dona não pode deixar de ser dona
    const eu = (await dona('GET', '/api/account')).dados.pessoa.id
    expect((await dona('PATCH', `/api/w/${ws}/members/${eu}`, { cargo: 'membro' })).status).toBe(409)
    expect((await caio('DELETE', `/api/w/${ws}/members/${caioId}`)).status).toBe(200)
    expect((await caio('GET', `/api/w/${ws}`)).status).toBe(404)
  })

  test('preferences per person', async () => {
    const p = (await dona('GET', `/api/w/${ws}/preferences`)).dados
    expect(p.notificacoes.tipos.aprovacoes).toBe(true)
    p.conversas.fixadas = ['x1']
    p.notificacoes.silencio = { de: '22:00', ate: '08:00' }
    await dona('PUT', `/api/w/${ws}/preferences`, p)
    const de_novo = (await dona('GET', `/api/w/${ws}/preferences`)).dados
    expect(de_novo.conversas.fixadas).toEqual(['x1'])
    expect(de_novo.notificacoes.silencio.de).toBe('22:00')
  })

  test('paused agent does not reply; duplicating copies the way', async () => {
    const painel = (await dona('GET', `/api/w/${ws}`)).dados
    const seiva = painel.agentes[0]
    await dona('PATCH', `/api/w/${ws}/agents/${seiva.id}`, { pausado: true, sitesLiberados: ['github.com'] })
    const conv = painel.conversas.find((c: Json) => c.agenteId === seiva.id)
    await dona('POST', `/api/w/${ws}/conversations/${conv.id}/messages`, { texto: 'oi' })
    await app.motor.ocioso()
    const ex = (await dona('GET', `/api/w/${ws}/runs`)).dados[0]
    expect(ex.estado).toBe('failed')
    expect(ex.erro).toContain('paused')
    const d = await dona('POST', `/api/w/${ws}/agents/${seiva.id}/duplicate`)
    expect(d.dados.agente.nome).toBe('Seiva 2')
    expect(d.dados.agente.sitesLiberados).toEqual(['github.com'])
    expect(d.dados.agente.pausado).toBe(false)
  })

  test('instruction versions come from the audit', async () => {
    const seiva = (await dona('GET', `/api/w/${ws}`)).dados.agentes[0]
    await dona('PATCH', `/api/w/${ws}/agents/${seiva.id}`, { instrucoes: 'Seja breve.' })
    const v = (await dona('GET', `/api/w/${ws}/agents/${seiva.id}/versions`)).dados
    expect(v[0].instrucoes).toContain('Help with whatever is needed')
  })

  test('task with due date, priority, comment and file', async () => {
    const t = (
      await dona('POST', `/api/w/${ws}/tasks`, {
        titulo: 'Fechar o beta',
        prazo: Date.now() + 86_400_000,
        prioridade: 'high',
      })
    ).dados
    expect(t.prioridade).toBe('high')
    const c = (await dona('POST', `/api/w/${ws}/tasks/${t.id}/comments`, { texto: 'falta o celular' })).dados
    expect(c.comentarios[0].texto).toBe('falta o celular')
    await dona('PATCH', `/api/w/${ws}/tasks/${t.id}`, { estado: 'done' })
    await dona('POST', `/api/w/${ws}/tasks/archive-done`)
    expect((await dona('GET', `/api/w/${ws}/tasks`)).dados[0].arquivada).toBe(true)
  })

  test('task and routine accept the old Portuguese values and reply in English', async () => {
    const seiva = (await dona('GET', `/api/w/${ws}`)).dados.agentes[0]
    const t = (await dona('POST', `/api/w/${ws}/tasks`, { titulo: 'Valores antigos', prioridade: 'alta' }))
      .dados
    expect(t.prioridade).toBe('high')
    expect(t.estado).toBe('todo')
    const feita = (
      await dona('PATCH', `/api/w/${ws}/tasks/${t.id}`, { estado: 'feita', prioridade: 'baixa' })
    ).dados
    expect(feita.estado).toBe('done')
    expect(feita.prioridade).toBe('low')
    const ruim = await dona('PATCH', `/api/w/${ws}/tasks/${t.id}`, { estado: 'pronta' })
    expect(ruim.status).toBe(400)
    const r = (
      await dona('POST', `/api/w/${ws}/routines`, {
        agenteId: seiva.id,
        nome: 'Antiga',
        gatilho: 'agenda',
        quando: '0 9 * * 1-5',
        instrucao: 'Dizer bom dia',
      })
    ).dados
    expect(r.gatilho).toBe('schedule')
    const nova = (
      await dona('POST', `/api/w/${ws}/routines`, {
        agenteId: seiva.id,
        nome: 'Nova',
        quando: '0 9 * * 1-5',
        instrucao: 'Dizer bom dia',
      })
    ).dados
    expect(nova.gatilho).toBe('schedule')
  })

  test('vault: expiry, scope without overwriting and history', async () => {
    const seiva = (await dona('GET', `/api/w/${ws}`)).dados.agentes[0]
    const it = (
      await dona('POST', `/api/w/${ws}/vault`, {
        tipo: 'chave',
        nome: 'API_X',
        valor: 'segredo',
        agentes: [seiva.id],
      })
    ).dados
    await dona('PATCH', `/api/w/${ws}/vault/${it.id}`, { expiraEm: Date.now() + 1000 })
    const depois = (await dona('GET', `/api/w/${ws}/vault`)).dados.find((x: Json) => x.id === it.id)
    expect(depois.agentes).toEqual([seiva.id])
    expect(depois.expiraEm).toBeGreaterThan(0)
    const h = (await dona('GET', `/api/w/${ws}/vault/${it.id}/history`)).dados
    expect(h.map((e: Json) => e.tipo)).toEqual(['cofre.alterado', 'cofre.criado'])
  })

  test('workspace cap and own prices', async () => {
    const w = await dona('PATCH', `/api/w/${ws}`, {
      ajustes: { tetoMensal: 50, precos: { 'modelo-x': { entrada: 1, saida: 2 } } },
    })
    expect(w.dados.ajustes.tetoMensal).toBe(50)
    expect(w.dados.ajustes.precos['modelo-x'].saida).toBe(2)
  })

  test('audit filters by person and period', async () => {
    const eu = (await dona('GET', '/api/account')).dados.pessoa.id
    const tudo = (await dona('GET', `/api/w/${ws}/audit?ator=${eu}`)).dados
    expect(tudo.length).toBeGreaterThan(3)
    expect(tudo.every((e: Json) => e.atorId === eu)).toBe(true)
    expect((await dona('GET', `/api/w/${ws}/audit?desde=${Date.now() + 60_000}`)).dados).toEqual([])
  })

  test('export and delete the workspace', async () => {
    const x = await dona('GET', `/api/w/${ws}/export`)
    expect(x.dados.formato).toBe('broto.chat/1')
    expect(x.dados.cofre[0].valor).toBeUndefined()
    const novo = (await dona('POST', '/api/workspaces', { nome: 'Outro time' })).dados
    expect((await dona('DELETE', `/api/w/${novo.id}`, { confirma: 'errado' })).status).toBe(400)
    expect((await dona('DELETE', `/api/w/${novo.id}`, { confirma: 'Outro time' })).status).toBe(200)
    expect((await dona('GET', `/api/w/${novo.id}`)).status).toBe(404)
  })
})
