import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-aprov-neg-')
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

const browser = () => {
  let cookie = ''
  return async (method: string, path: string, body?: unknown): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(path, {
      method: method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const type = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: type.includes('json') ? await r.json() : await r.text() }
  }
}

const owner = browser()
const member = browser()
const outside = browser()
let ws = ''
let otherWs = ''

/** Faz a Seiva pedir um ok (rodar comando) e devolve a aprovação pendente. */
const generateRequest = async (text: string) => {
  const w = await owner('GET', `/api/w/${ws}`)
  const general = w.dados.conversas.find((c: { nome: string }) => c.nome === 'general')
  await owner('POST', `/api/w/${ws}/conversations/${general.id}/messages`, { texto: text })
  await app.motor.idle()
  const pend = (await owner('GET', `/api/w/${ws}/approvals?estado=pending`)).dados
  return pend.at(-1)
}

describe('approvals: denial cases', () => {
  beforeAll(async () => {
    const r = await owner('POST', '/api/account/signup', {
      nome: 'Rita',
      email: 'rita@ap.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    const w = await owner('GET', `/api/w/${ws}`)
    const seiva = w.dados.agentes[0]
    await owner('PATCH', `/api/w/${ws}/agents/${seiva.id}`, {
      acessos: { ...seiva.acessos, comandos: 'escrever' },
    })
    const cv = await owner('POST', `/api/w/${ws}/invites`, { email: 'beto@ap.com' })
    const token = String(cv.dados.link ?? cv.dados.url ?? '').split('/convite/')[1] ?? cv.dados.token
    await member('POST', '/api/account/signup', { nome: 'Beto', email: 'beto@ap.com', senha: '12345678' })
    await member('POST', `/api/invite/${token}/accept`)
    const o = await outside('POST', '/api/account/signup', {
      nome: 'Caio',
      email: 'caio@ap.com',
      senha: '12345678',
    })
    otherWs = o.dados.workspaces[0].id
  })

  test('member without permission does not decide the request of an agent they do not look after', async () => {
    const approval = await generateRequest('@Seiva rode `echo negado-1`')
    expect(approval?.estado).toBe('pending')
    const r = await member('POST', `/api/w/${ws}/approvals/${approval.id}`, { decisao: 'approved' })
    expect(r.status).toBe(403)
    const r2 = await member('POST', `/api/w/${ws}/approvals/${approval.id}`, { decisao: 'declined' })
    expect(r2.status).toBe(403)
    const from = (await owner('GET', `/api/w/${ws}/approvals?estado=pending`)).dados.find(
      (a: { id: string }) => a.id === approval.id,
    )
    expect(from?.estado).toBe('pending')
  })

  test('outside the workspace: neither decides nor reads', async () => {
    const approval = await generateRequest('@Seiva rode `echo negado-2`')
    const d = await outside('POST', `/api/w/${ws}/approvals/${approval.id}`, { decisao: 'approved' })
    expect([401, 403, 404]).toContain(d.status)
    const l = await outside('GET', `/api/w/${ws}/approvals`)
    expect([401, 403, 404]).toContain(l.status)
    // a aprovação de um workspace não vale por outro workspace
    const cruzado = await outside('POST', `/api/w/${otherWs}/approvals/${approval.id}`, {
      decisao: 'approved',
    })
    expect(cruzado.status).toBeGreaterThanOrEqual(400)
    const from = (await owner('GET', `/api/w/${ws}/approvals?estado=pending`)).dados.find(
      (a: { id: string }) => a.id === approval.id,
    )
    expect(from?.estado).toBe('pending')
  })

  test('no session, 401', async () => {
    const anonimo = browser()
    const approval = (await owner('GET', `/api/w/${ws}/approvals?estado=pending`)).dados[0]
    const r = await anonimo('POST', `/api/w/${ws}/approvals/${approval.id}`, { decisao: 'approved' })
    expect(r.status).toBe(401)
  })

  test('invalid body and nonexistent approval', async () => {
    const approval = (await owner('GET', `/api/w/${ws}/approvals?estado=pending`)).dados[0]
    const bad = await owner('POST', `/api/w/${ws}/approvals/${approval.id}`, { decisao: 'talvez' })
    expect(bad.status).toBe(400)
    const not = await owner('POST', `/api/w/${ws}/approvals/nao-existe`, { decisao: 'approved' })
    expect(not.status).toBe(404)
  })

  test('deciding twice: the second is 409 and does not change the result', async () => {
    const approval = await generateRequest('@Seiva rode `echo negado-3`')
    const a = await owner('POST', `/api/w/${ws}/approvals/${approval.id}`, { decisao: 'declined' })
    expect(a.status).toBe(200)
    const b = await owner('POST', `/api/w/${ws}/approvals/${approval.id}`, { decisao: 'approved' })
    expect(b.status).toBe(409)
    const list = (await owner('GET', `/api/w/${ws}/approvals?estado=recusada`)).dados
    expect(list.some((x: { id: string }) => x.id === approval.id)).toBe(true)
  })

  test('decision with an old version is 409, does not decide and stays in the trail (#533)', async () => {
    const approval = await generateRequest('@Seiva rode `echo negado-versao`')
    expect(approval.versao).toMatch(/^[0-9a-f]{16}$/)
    const old = await owner('POST', `/api/w/${ws}/approvals/${approval.id}`, {
      decisao: 'approved',
      versao: '0000000000000000',
    })
    expect(old.status).toBe(409)
    const still = (await owner('GET', `/api/w/${ws}/approvals?estado=pending`)).dados.find(
      (a: { id: string }) => a.id === approval.id,
    )
    expect(still?.estado).toBe('pending')
    const certa = await owner('POST', `/api/w/${ws}/approvals/${approval.id}`, {
      decisao: 'declined',
      versao: approval.versao,
    })
    expect(certa.status).toBe(200)
    expect(certa.dados.estado).toBe('declined')
  })

  test('decision coming from the notch keeps the notch place in the approval and in the trail (#655)', async () => {
    const approval = await generateRequest('@Seiva rode `echo do-notch`')
    const r = await owner('POST', `/api/w/${ws}/approvals/${approval.id}`, {
      decisao: 'declined',
      versao: approval.versao,
      onde: 'notch',
      metodo: 'tap',
    })
    expect(r.status).toBe(200)
    expect(r.dados.estado).toBe('declined')
    expect(r.dados.decididaOnde).toBe('notch')
    const ev = database
      .events(ws, 200)
      .find(
        (e) =>
          e.tipo === 'aprovacao.recusada' &&
          (e.dados as { aprovacaoId?: string })?.aprovacaoId === approval.id,
      )
    expect(ev?.dados).toMatchObject({ onde: 'notch', metodo: 'tap' })
  })

  test('notch does not approve high risk, an action that does not return, vault or command: 403 (#655)', async () => {
    const base = await generateRequest('@Seiva rode `echo base-notch`')
    // o pedido real é rodar_comando: aprovar pelo notch é 403
    const cases: Array<{ ferramenta: string; risco: 'low' | 'medium' | 'high'; irreversivel?: boolean }> = [
      { ferramenta: 'web_buscar', risco: 'high' },
      { ferramenta: 'email_enviar', risco: 'low', irreversivel: true },
      { ferramenta: 'cofre_usar', risco: 'low' },
      { ferramenta: 'rodar_comando', risco: 'low' },
    ]
    for (const c of cases) {
      const approval = database.createApproval({
        workspaceId: ws,
        execucaoId: base.execucaoId,
        agenteId: base.agenteId,
        conversaId: base.conversaId,
        ferramenta: c.ferramenta,
        argumentos: {},
        chamadaId: `notch-${c.ferramenta}`,
        titulo: `Pedido ${c.ferramenta}`,
        resumo: '',
        risco: c.risco,
        motivo: 'teste',
        liberavel: false,
        irreversivel: c.irreversivel ?? false,
      })
      const r = await owner('POST', `/api/w/${ws}/approvals/${approval.id}`, {
        decisao: 'approved',
        onde: 'notch',
        metodo: 'hold',
        segurouMs: 2000,
      })
      expect(r.status).toBe(403)
      expect(database.approval(approval.id)?.estado).toBe('pending')
      expect(database.approval(approval.id)?.decididaOnde ?? null).toBeNull()
    }
    const real = await owner('POST', `/api/w/${ws}/approvals/${base.id}`, {
      decisao: 'approved',
      onde: 'notch',
    })
    expect(real.status).toBe(403)
    expect(database.approval(base.id)?.estado).toBe('pending')
    // recusar pelo notch passa
    const rec = await owner('POST', `/api/w/${ws}/approvals/${base.id}`, {
      decisao: 'declined',
      onde: 'notch',
    })
    expect(rec.status).toBe(200)
  })

  test('low request approved by the notch records the notch place and shows in the trail (#655)', async () => {
    const base = await generateRequest('@Seiva rode `echo baixo-notch`')
    const approval = database.createApproval({
      workspaceId: ws,
      execucaoId: base.execucaoId,
      agenteId: base.agenteId,
      conversaId: base.conversaId,
      ferramenta: 'web_buscar',
      argumentos: {},
      chamadaId: 'notch-baixo',
      titulo: 'Buscar na web',
      resumo: '',
      risco: 'low',
      motivo: 'teste',
      liberavel: false,
    })
    const r = await owner('POST', `/api/w/${ws}/approvals/${approval.id}`, {
      decisao: 'approved',
      onde: 'notch',
      metodo: 'tap',
    })
    expect(r.status).toBe(200)
    expect(r.dados.estado).toBe('approved')
    expect(r.dados.decididaOnde).toBe('notch')
    const ev = database
      .events(ws, 200)
      .find(
        (e) =>
          e.tipo === 'aprovacao.aprovada' &&
          (e.dados as { aprovacaoId?: string })?.aprovacaoId === approval.id,
      )
    expect(ev?.dados).toMatchObject({ onde: 'notch', metodo: 'tap' })
    await owner('POST', `/api/w/${ws}/approvals/${base.id}`, { decisao: 'declined' })
  })

  test('unknown place is 400 and the request stays pending', async () => {
    const approval = await generateRequest('@Seiva rode `echo lugar-errado`')
    const r = await owner('POST', `/api/w/${ws}/approvals/${approval.id}`, {
      decisao: 'approved',
      onde: 'relogio',
    })
    expect(r.status).toBe(400)
    const still = (await owner('GET', `/api/w/${ws}/approvals?estado=pending`)).dados.find(
      (a: { id: string }) => a.id === approval.id,
    )
    expect(still?.estado).toBe('pending')
  })

  test('vault request: approving without a value is 400 and the request stays pending', async () => {
    const w = await owner('GET', `/api/w/${ws}`)
    const dm = w.dados.conversas.find((c: { tipo: string }) => c.tipo === 'direct')
    await owner('POST', `/api/w/${ws}/conversations/${dm.id}/messages`, { texto: 'peça a chave CHAVE_NEG' })
    await app.motor.idle()
    const approval = (await owner('GET', `/api/w/${ws}/approvals?estado=pending`)).dados.find(
      (a: { ferramenta: string }) => a.ferramenta === 'cofre_pedir',
    )
    expect(approval).toBeTruthy()
    const without = await owner('POST', `/api/w/${ws}/approvals/${approval.id}`, { decisao: 'approved' })
    expect(without.status).toBe(400)
    const memberTry = await member('POST', `/api/w/${ws}/approvals/${approval.id}`, {
      decisao: 'approved',
      valor: 'abc',
    })
    expect(memberTry.status).toBe(403)
    const vault = (await owner('GET', `/api/w/${ws}/vault`)).dados
    expect(vault.some((i: { nome: string }) => i.nome === 'CHAVE_NEG')).toBe(false)
    // duas decisões ao mesmo tempo (Conversa e notch): uma guarda, a outra é 409 (#533)
    const [x, y] = await Promise.all([
      owner('POST', `/api/w/${ws}/approvals/${approval.id}`, { decisao: 'approved', valor: 'valor-um' }),
      owner('POST', `/api/w/${ws}/approvals/${approval.id}`, { decisao: 'approved', valor: 'valor-dois' }),
    ])
    expect([x.status, y.status].sort()).toEqual([200, 409])
    const saved = (await owner('GET', `/api/w/${ws}/vault`)).dados.filter(
      (i: { nome: string }) => i.nome === 'CHAVE_NEG',
    )
    expect(saved).toHaveLength(1)
  })

  test('marking read only requires the current fingerprint of the tool (409 if old)', async () => {
    const cx = database.createConnection({
      workspaceId: ws,
      app: 'mcp',
      nome: 'Ficha',
      slug: 'ficha',
      transporte: 'http',
      url: 'http://127.0.0.1:1',
      args: [],
      autenticacao: 'none',
    })
    database.updateConnection(cx.id, {
      ferramentas: [
        {
          nome: 'ler_nota',
          titulo: 'Ler nota',
          descricao: '',
          parametros: {},
          soLeitura: false,
          destrutiva: false,
          impressao: 'atual',
          alterada: true,
        },
      ],
    } as never)
    const url = `/api/w/${ws}/connections/${cx.id}/tools/ler_nota/read`
    const old = await owner('PUT', url, { soLeitura: false, impressao: 'velha' })
    expect(old.status).toBe(409)
    const without = await owner('PUT', url, { soLeitura: true })
    expect(without.status).toBe(400)
    expect(database.connection(cx.id)?.ferramentas[0]?.alterada).toBe(true)
    const ok = await owner('PUT', url, { soLeitura: true, impressao: 'atual' })
    expect(ok.status).toBe(200)
    const dep = database.connection(cx.id)?.ferramentas[0]
    expect(dep?.leituraDaPessoa).toBe(true)
    expect(dep?.alterada).toBe(false)
  })
})
