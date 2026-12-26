import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import type { Notice } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { type NoticeView, visibleNotice } from './visibleNotice'

const dir = temporaryFolder('broto-eventos-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', PUBLIC_URL: 'http://broto.test' })
let app: ReturnType<typeof createApp>
const database = new Db()

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('z'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const browser = () => {
  let cookie = ''
  const request = async (
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(path, {
      method: method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    return {
      status: r.status,
      dados: (r.headers.get('content-type') ?? '').includes('json') ? await r.json() : null,
    }
  }
  /** Abre o /eventos e devolve uma função que lê até achar `ate` (ou o tempo acabar). */
  const listen = async (ws: string, lastId?: string) => {
    const r = await app.app.request(`/api/w/${ws}/events`, {
      headers: { cookie, ...(lastId ? { 'last-event-id': lastId } : {}) },
    })
    expect(r.status).toBe(200)
    const reader = (r.body as ReadableStream<Uint8Array>).getReader()
    const dec = new TextDecoder()
    let text = ''
    const read = async (until: string, ms = 5000) => {
      const end = Date.now() + ms
      while (!text.includes(until) && Date.now() < end) {
        const x = await Promise.race([reader.read(), Bun.sleep(end - Date.now()).then(() => null)])
        if (!x || x.done) break
        text += dec.decode(x.value)
      }
      return text
    }
    return { le: read, fecha: () => reader.cancel() }
  }
  return Object.assign(request, { ouve: listen })
}

describe('/events only delivers what the person sees (#593)', () => {
  const ana = browser()
  const bia = browser()
  let ws = ''
  let biaId = ''

  test('the message of a DM between A and an agent does not reach the SSE of B', async () => {
    ws = (await ana('POST', '/api/account/signup', { nome: 'Ana', email: 'ana@acme.com', senha: '12345678' }))
      .dados.workspaces[0].id
    const cv = await ana('POST', `/api/w/${ws}/invites`, { email: 'bia@acme.com' })
    biaId = (
      await bia('POST', '/api/account/signup', {
        nome: 'Bia',
        email: 'bia@acme.com',
        senha: '12345678',
        convite: cv.dados.link.split('/convite/')[1],
      })
    ).dados.pessoa.id
    const state = (await ana('GET', `/api/w/${ws}`)).dados
    const dm = state.conversas.find((c: Json) => c.tipo !== 'channel')
    expect(dm).toBeTruthy()
    // a Bia não participa da DM da Ana
    expect((await bia('GET', `/api/w/${ws}/conversations/${dm.id}`)).status).toBe(404)

    const sseBia = await bia.ouve(ws)
    const sseAna = await ana.ouve(ws)
    await sseBia.le('pronto')
    await sseAna.le('pronto')

    const r = await ana('POST', `/api/w/${ws}/conversations/${dm.id}/messages`, { texto: 'SEGREDO-DA-DM' })
    expect(r.status).toBeLessThan(300)
    app.central.notify(ws, { tipo: 'escopo', conversaId: dm.id, agenteId: dm.agenteId ?? 'ag' })
    // um canal com todos: a Bia recebe esse aviso, então tudo o que veio antes já passou pela fila dela
    expect((await ana('POST', `/api/w/${ws}/conversations`, { nome: 'geral-dois' })).status).toBe(201)

    const fromAna = await sseAna.le('"tipo":"escopo"')
    const fromBia = await sseBia.le('geral-dois')
    await sseAna.fecha()
    await sseBia.fecha()

    expect(fromAna).toContain('SEGREDO-DA-DM')
    expect(fromBia).toContain('geral-dois')
    expect(fromBia).not.toContain('SEGREDO-DA-DM')
    expect(fromBia).not.toContain(dm.id)
    expect(fromBia).not.toContain('"tipo":"escopo"')
    expect(fromAna).toContain('"tipo":"escopo"')
  })

  test('run and approval request of the DM of A reach B only with id, state and agent (#662)', async () => {
    const state = (await ana('GET', `/api/w/${ws}`)).dados
    const dm = state.conversas.find((c: Json) => c.tipo !== 'channel')
    const agentId: string = dm.agenteId ?? state.agentes[0].id
    // a Bia vê o agente: sem a regra, receberia o pedido inteiro
    expect((await bia('GET', `/api/w/${ws}`)).dados.agentes.some((a: Json) => a.id === agentId)).toBe(true)

    const e = database.createRun({
      workspaceId: ws,
      agenteId: agentId,
      conversaId: dm.id,
      pedido: 'PEDIDO-SECRETO',
      titulo: 'TITULO-SECRETO',
    })
    const approval = database.createApproval({
      workspaceId: ws,
      execucaoId: e.id,
      agenteId: agentId,
      conversaId: dm.id,
      ferramenta: 'email_enviar',
      argumentos: { para: 'ARG-SECRETO' },
      titulo: 'AP-TITULO-SECRETO',
      resumo: 'RESUMO-SECRETO',
      risco: 'high',
      motivo: 'MOTIVO-SECRETO',
      liberavel: false,
      chamadaId: 'ch1',
    })

    const sseBia = await bia.ouve(ws)
    const sseAna = await ana.ouve(ws)
    await sseBia.le('pronto')
    await sseAna.le('pronto')
    app.central.notify(ws, { tipo: 'execucao', execucao: e })
    app.central.notify(ws, { tipo: 'aprovacao', aprovacao: approval })
    const fromAna = await sseAna.le('RESUMO-SECRETO')
    const fromBia = await sseBia.le(`"id":"${approval.id}"`)
    await sseAna.fecha()
    await sseBia.fecha()

    // Ana participa e decide: recebe tudo
    expect(fromAna).toContain('PEDIDO-SECRETO')
    expect(fromAna).toContain('RESUMO-SECRETO')
    // Bia: o aviso chega (a lista dela fica certa), sem nada da conversa
    expect(fromBia).toContain(e.id)
    expect(fromBia).toContain(approval.id)
    expect(fromBia).toContain('"reservada":true')
    for (const s of ['SECRETO', dm.id]) expect(fromBia).not.toContain(s)

    // REST, com a mesma regra
    const biaText = JSON.stringify([
      (await bia('GET', `/api/w/${ws}/runs`)).dados,
      (await bia('GET', `/api/w/${ws}/approvals`)).dados,
      (await bia('GET', `/api/w/${ws}`)).dados.aprovacoes,
      (await bia('GET', `/api/w/${ws}/home`)).dados.ativas,
      (await bia('GET', `/api/w/${ws}/agents/${agentId}`)).dados.execucoes,
    ])
    expect(biaText).toContain(e.id)
    expect(biaText).toContain(approval.id)
    for (const s of ['SECRETO', dm.id]) expect(biaText).not.toContain(s)
    expect((await bia('GET', `/api/w/${ws}/runs/${e.id}/detail`)).status).toBe(404)

    const anaApprovals = (await ana('GET', `/api/w/${ws}/approvals`)).dados
    expect(anaApprovals.find((x: Json) => x.id === approval.id).resumo).toBe('RESUMO-SECRETO')
    expect((await ana('GET', `/api/w/${ws}/runs/${e.id}/detail`)).status).toBe(200)
  })

  test('whoever decides the request sees it whole even outside the conversation (#662)', async () => {
    // uma DM da Bia com o agente: a Ana não participa, mas é dona e decide os pedidos
    const agentId: string = (await ana('GET', `/api/w/${ws}`)).dados.agentes[0].id
    const dmBia = database.createConversation(ws, 'direct', 'bia', [
      { tipo: 'person', id: biaId },
      { tipo: 'agent', id: agentId },
    ])
    expect((await ana('GET', `/api/w/${ws}/conversations/${dmBia.id}`)).status).toBe(404)
    const e = database.createRun({
      workspaceId: ws,
      agenteId: agentId,
      conversaId: dmBia.id,
      pedido: 'DA-BIA',
    })
    const approval = database.createApproval({
      workspaceId: ws,
      execucaoId: e.id,
      agenteId: agentId,
      conversaId: dmBia.id,
      ferramenta: 'email_enviar',
      argumentos: {},
      titulo: 't',
      resumo: 'RESUMO-DA-BIA',
      risco: 'high',
      motivo: 'm',
      liberavel: false,
      chamadaId: 'ch2',
    })
    const list = (await ana('GET', `/api/w/${ws}/approvals`)).dados
    expect(list.find((x: Json) => x.id === approval.id).resumo).toBe('RESUMO-DA-BIA')
    // a execução não é pedido de ok: fica reservada para quem não está na conversa
    const runs = (await ana('GET', `/api/w/${ws}/runs`)).dados
    expect(JSON.stringify(runs)).not.toContain('DA-BIA')
  })

  test('memories and agent screen outside the scope give 404; owner sees (#626)', async () => {
    // agente num setor da Ana; a Bia (restrita aos setores dela, sem nenhum) não vê
    const department = await ana('POST', `/api/w/${ws}/departments`, { nome: 'Financeiro' })
    expect(department.status).toBeLessThan(300)
    const fresh = await ana('POST', `/api/w/${ws}/agents`, {
      nome: 'Fausto',
      funcao: 'contas',
      setorId: department.dados.id,
    })
    expect(fresh.status).toBeLessThan(300)
    const agentId: string = (fresh.dados.agente ?? fresh.dados).id
    database.createMemory({ workspaceId: ws, agenteId: agentId, texto: 'MEMORIA-RESTRITA', origem: 'person' })
    expect(
      (await ana('PATCH', `/api/w/${ws}/members/${biaId}`, { escopo: 'setores', setores: [] })).status,
    ).toBeLessThan(300)
    expect((await bia('GET', `/api/w/${ws}`)).dados.agentes.some((a: Json) => a.id === agentId)).toBe(false)

    const machineId = database.createMachine(
      { workspaceId: ws, nome: 'mac', tipo: 'connected' },
      'hash-de-teste',
    ).id
    const memBia = await bia('GET', `/api/w/${ws}/agents/${agentId}/memories`)
    expect(memBia.status).toBe(404)
    expect(JSON.stringify(memBia.dados)).not.toContain('MEMORIA-RESTRITA')
    const memAna = await ana('GET', `/api/w/${ws}/agents/${agentId}/memories`)
    expect(memAna.status).toBe(200)
    expect(JSON.stringify(memAna.dados)).toContain('MEMORIA-RESTRITA')
    for (const end of ['', '/uso', '/foto', '/miniatura'])
      expect((await bia('GET', `/api/w/${ws}/machines/${machineId}/screen/${agentId}${end}`)).status).toBe(
        404,
      )
    expect((await ana('GET', `/api/w/${ws}/machines/${machineId}/screen/${agentId}`)).status).toBe(200)
    expect((await ana('GET', `/api/w/${ws}/machines/${machineId}/screen/${agentId}/usage`)).status).toBe(200)
    // máquina desligada: a miniatura não liga nada e devolve vazio (a página mostra o repouso)
    expect((await ana('GET', `/api/w/${ws}/machines/${machineId}/screen/${agentId}/thumbnail`)).status).toBe(
      204,
    )
    // volta a Bia ao escopo de antes
    await ana('PATCH', `/api/w/${ws}/members/${biaId}`, { escopo: null })
  })

  test('reconnecting with Last-Event-ID resends what was missed through the same filter; odd id asks to reload (#694)', async () => {
    const state = (await ana('GET', `/api/w/${ws}`)).dados
    const dm = state.conversas.find((c: Json) => c.tipo !== 'channel')
    const sse = await bia.ouve(ws)
    await sse.le('pronto')
    app.central.notify(ws, { tipo: 'escopo', conversaId: dm.id, agenteId: 'ag' })
    const general = await ana('POST', `/api/w/${ws}/conversations`, { nome: 'canal-retoma-1' })
    expect(general.status).toBe(201)
    const seen = await sse.le('canal-retoma-1')
    await sse.fecha()
    const block = seen.split('\n\n').find((x) => x.includes('canal-retoma-1')) ?? ''
    const id1 = /^id: (\S+)$/m.exec(block)?.[1] ?? ''
    expect(id1).not.toBe('')
    // a Bia "caiu" depois do canal 1; enquanto isso saem um aviso reservado e um canal 2
    app.central.notify(ws, { tipo: 'escopo', conversaId: dm.id, agenteId: 'ag' })
    expect((await ana('POST', `/api/w/${ws}/conversations`, { nome: 'canal-retoma-2' })).status).toBe(201)
    const rollback = await bia.ouve(ws, id1)
    const text = await rollback.le('canal-retoma-2')
    await rollback.fecha()
    expect(text).toContain('canal-retoma-2')
    expect(text).not.toContain('canal-retoma-1')
    expect(text).not.toContain('"tipo":"escopo"')
    expect(text).not.toContain(dm.id)
    expect(text).not.toContain('recarregue')
    // id de outro lugar: nada vaza, só o pedido de recarregar
    const estranho = await bia.ouve(ws, 'deadbeef.1')
    const t2 = await estranho.le('recarregue')
    await estranho.fecha()
    expect(t2).toContain('event: recarregue')
    expect(t2).not.toContain('canal-retoma')
  })

  test('whoever leaves the team stops receiving, even with the SSE open', async () => {
    const sseBia = await bia.ouve(ws)
    const sseAna = await ana.ouve(ws)
    await sseBia.le('pronto')
    await sseAna.le('pronto')

    expect((await ana('DELETE', `/api/w/${ws}/members/${biaId}`)).status).toBeLessThan(300)
    const fresh = await ana('POST', `/api/w/${ws}/vault`, { tipo: 'chave', nome: 'CHAVE_DEPOIS', valor: 'x' })
    expect(fresh.status).toBe(201)

    const fromAna = await sseAna.le('CHAVE_DEPOIS')
    const fromBia = await sseBia.le('CHAVE_DEPOIS', 1500)
    await sseAna.fecha()
    await sseBia.fecha()
    expect(fromAna).toContain('CHAVE_DEPOIS')
    expect(fromBia).not.toContain('CHAVE_DEPOIS')
  })

  test('an agent that joins a channel by mention is announced once, only when it really joins (#1189)', async () => {
    const general = (await ana('GET', `/api/w/${ws}`)).dados.conversas.find((c: Json) => c.nome === 'general')
    const nina = database.createAgent(ws, {
      nome: 'Nina',
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'default',
      acessos: {},
      responsavelId: null,
    })
    const stream = await ana.ouve(ws)
    await stream.le('pronto')
    const say = (texto: string) => ana('POST', `/api/w/${ws}/conversations/${general.id}/messages`, { texto })

    await say('@Nina oi')
    const first = await stream.le('"tipo":"conversa"')
    expect(first).toContain('"tipo":"conversa"')
    const view = (await ana('GET', `/api/w/${ws}/conversations/${general.id}`)).dados
    expect(view.participantes).toContainEqual({ tipo: 'agent', id: nina.id })

    await app.motor.idle()
    await say('@Nina de novo')
    app.central.notify(ws, { tipo: 'escopo', conversaId: general.id, agenteId: nina.id })
    const all = await stream.le('"tipo":"escopo"')
    expect(all.split('"tipo":"conversa"').length).toBe(2)
    await stream.fecha()
    await app.motor.idle()
  })
})

describe('avisoVisivel', () => {
  const restrita: NoticeView = {
    pessoaId: 'p1',
    tudo: false,
    ve: (id) => id === 'ag-meu',
    setores: new Set(['s1']),
    auditoria: false,
    decide: () => false,
    routineAgent: () => null,
  }
  const participa = (id: string) => (id === 'c-minha' ? true : id === 'c-apagada' ? null : false)
  const withoutRun = () => null
  const msg = (conversationId: string) =>
    ({
      tipo: 'mensagem',
      conversaId: conversationId,
      mensagem: { conversaId: conversationId },
    }) as unknown as Notice
  const using = (type: string, key: string, x: object) => ({ tipo: type, [key]: x }) as unknown as Notice

  test('message and conversation only for whoever takes part', () => {
    expect(visibleNotice(msg('c-minha'), restrita, participa, withoutRun)).not.toBeNull()
    expect(visibleNotice(msg('c-outra'), restrita, participa, withoutRun)).toBeNull()
    expect(
      visibleNotice(
        using('conversa', 'conversa', { id: 'c-outra', nome: 'x' }),
        restrita,
        participa,
        withoutRun,
      ),
    ).toBeNull()
    expect(
      visibleNotice(using('conversa', 'conversa', { id: 'c-minha' }), restrita, participa, withoutRun),
    ).not.toBeNull()
  })

  test('deleted channel goes to everyone, without name or description', () => {
    const a = {
      tipo: 'conversa',
      removida: true,
      conversa: { id: 'c-apagada', nome: 'segredo', descricao: 'd' },
    }
    const r = visibleNotice(a as unknown as Notice, restrita, participa, withoutRun) as Json
    expect(r.conversa.id).toBe('c-apagada')
    expect(JSON.stringify(r)).not.toContain('segredo')
    // removida de uma conversa que ainda existe e a pessoa não participa: nada
    expect(
      visibleNotice(
        { ...a, conversa: { id: 'c-outra' } } as unknown as Notice,
        restrita,
        participa,
        withoutRun,
      ),
    ).toBeNull()
  })

  test('conversation scope only for whoever takes part', () => {
    const esc = (conversationId: string) =>
      ({ tipo: 'escopo', conversaId: conversationId, agenteId: 'ag-meu' }) as Notice
    expect(visibleNotice(esc('c-minha'), restrita, participa, withoutRun)).not.toBeNull()
    expect(visibleNotice(esc('c-outra'), restrita, participa, withoutRun)).toBeNull()
    expect(visibleNotice(esc('c-apagada'), restrita, participa, withoutRun)).toBeNull()
    const fromOtherAgent = { tipo: 'escopo', conversaId: 'c-minha', agenteId: 'ag-outro' } as Notice
    expect(visibleNotice(fromOtherAgent, restrita, participa, withoutRun)).toBeNull()
  })

  test('the rest follows the agent scope, like the routes', () => {
    const cases: [Notice, boolean][] = [
      [using('memoria', 'memoria', { agenteId: 'ag-outro' }), false],
      [using('memoria', 'memoria', { agenteId: 'ag-meu' }), true],
      [using('aprovacao', 'aprovacao', { agenteId: 'ag-outro' }), false],
      [using('execucao', 'execucao', { agenteId: 'ag-outro' }), false],
      [using('entrega', 'entrega', { agenteId: 'ag-outro' }), false],
      [using('tela', 'tela', { agenteId: 'ag-outro' }), false],
      [{ tipo: 'tela_uso', maquinaId: 'm', agenteId: 'ag-outro', em: 1 }, false],
      [using('delegacao', 'delegacao', { deAgenteId: 'ag-outro', paraAgenteId: 'ag-meu' }), true],
      [using('delegacao', 'delegacao', { deAgenteId: 'ag-outro', paraAgenteId: 'ag-x' }), false],
      [using('tarefa', 'tarefa', { agenteId: null }), true],
      [using('pagina', 'pagina', { setorId: 's2' }), false],
      [using('pagina', 'pagina', { setorId: 's1' }), true],
      [using('mudanca', 'mudanca', { alvoTipo: 'agente', alvoId: 'ag-outro' }), false],
      [using('mudanca', 'mudanca', { alvoTipo: 'pessoa', alvoId: 'p1' }), true],
      [using('mudanca', 'mudanca', { alvoTipo: 'rotina', alvoId: 'r1', emNomeDe: 'other' }), false],
      [using('cofre', 'item', { id: 'k' }), true],
      [{ tipo: 'membros' }, true],
    ]
    for (const [a, ok] of cases)
      expect([a.tipo, visibleNotice(a, restrita, participa, withoutRun) !== null]).toEqual([a.tipo, ok])
  })

  test('run and request of another person conversation go out reserved; whoever decides sees the request (#662)', () => {
    const ex = {
      id: 'e1',
      agenteId: 'ag-meu',
      conversaId: 'c-outra',
      threadId: 't',
      pessoaId: 'p2',
      pedido: 'X-SEGREDO',
      titulo: 'X-SEGREDO',
      passos: [{ texto: 'X-SEGREDO' }],
      erro: 'X-SEGREDO',
      estado: 'running',
    }
    const r = visibleNotice(using('execucao', 'execucao', ex), restrita, participa, withoutRun) as Json
    expect(r.execucao).toMatchObject({ id: 'e1', agenteId: 'ag-meu', estado: 'running', reservada: true })
    expect(JSON.stringify(r)).not.toContain('SEGREDO')
    expect(JSON.stringify(r)).not.toContain('c-outra')
    const my = visibleNotice(
      using('execucao', 'execucao', { ...ex, conversaId: 'c-minha' }),
      restrita,
      participa,
      withoutRun,
    ) as Json
    expect(my.execucao.pedido).toBe('X-SEGREDO')
    const withoutConversation = visibleNotice(
      using('execucao', 'execucao', { ...ex, conversaId: null }),
      restrita,
      participa,
      withoutRun,
    ) as Json
    expect(withoutConversation.execucao.reservada).toBeUndefined()

    const approval = {
      id: 'a1',
      agenteId: 'ag-meu',
      conversaId: 'c-outra',
      versao: 'v-SEGREDO',
      ferramenta: 'X-SEGREDO',
      argumentos: { a: 'X-SEGREDO' },
      titulo: 'X-SEGREDO',
      resumo: 'X-SEGREDO',
      motivo: 'X-SEGREDO',
      estado: 'pending',
    }
    const ra = visibleNotice(
      using('aprovacao', 'aprovacao', approval),
      restrita,
      participa,
      withoutRun,
    ) as Json
    expect(ra.aprovacao).toMatchObject({ id: 'a1', agenteId: 'ag-meu', estado: 'pending', reservada: true })
    expect(JSON.stringify(ra)).not.toContain('SEGREDO')
    const decide: NoticeView = { ...restrita, decide: (id) => id === 'ag-outro' || id === 'ag-meu' }
    expect(
      (visibleNotice(using('aprovacao', 'aprovacao', approval), decide, participa, withoutRun) as Json)
        .aprovacao.resumo,
    ).toBe('X-SEGREDO')
    // quem decide recebe o pedido mesmo de agente fora do escopo dele
    expect(
      visibleNotice(
        using('aprovacao', 'aprovacao', { ...approval, agenteId: 'ag-outro' }),
        decide,
        participa,
        withoutRun,
      ),
    ).not.toBeNull()
  })

  test('scheduled message only for who wrote it; meeting and its notices only for who recorded it', () => {
    const everything: NoticeView = { ...restrita, tudo: true, ve: () => true, auditoria: true }
    const from = (personId: string): Notice[] => [
      using('agendada', 'agendada', { pessoaId: personId, conversaId: 'c-minha' }),
      using('reuniao', 'reuniao', { pessoaId: personId }),
      { tipo: 'reuniao-trecho', reuniaoId: 'r', pessoaId: personId, trecho: {} } as unknown as Notice,
      { tipo: 'reuniao-transcricao', reuniaoId: 'r', pessoaId: personId, trechos: null } as Notice,
      { tipo: 'reuniao-comecando', pessoaId: personId, evento: {} } as unknown as Notice,
    ]
    for (const a of from('p1'))
      expect([a.tipo, visibleNotice(a, restrita, participa, withoutRun) !== null]).toEqual([a.tipo, true])
    for (const a of from('p2'))
      expect([a.tipo, visibleNotice(a, everything, participa, withoutRun) !== null]).toEqual([a.tipo, false])
  })

  test('deleted department goes to everyone with only the id; live department only to whoever sees it', () => {
    const department = {
      id: 's2',
      workspaceId: 'w',
      nome: 'S-SEGREDO',
      cor: '#f00',
      responsavelId: 'p9',
      criadoEm: 1,
    }
    const r = visibleNotice(
      { tipo: 'setor', removido: true, setor: department } as unknown as Notice,
      restrita,
      participa,
      withoutRun,
    ) as Json
    expect(r.setor).toMatchObject({ id: 's2', nome: '', responsavelId: null })
    expect(JSON.stringify(r)).not.toContain('SEGREDO')
    expect(visibleNotice(using('setor', 'setor', department), restrita, participa, withoutRun)).toBeNull()
    expect(
      visibleNotice(using('setor', 'setor', { ...department, id: 's1' }), restrita, participa, withoutRun),
    ).not.toBeNull()
  })

  test('the disk lock reaches everyone', () => {
    const disk = { tipo: 'disco', travado: true, desde: 1, livre: 0, total: 1, destravaCom: 1 } as Notice
    expect(visibleNotice(disk, restrita, participa, withoutRun)).toBe(disk)
  })

  test('type outside the list is not delivered', () => {
    const estranho = { tipo: 'broto-prefs', pessoaId: 'p1', prefs: {} } as unknown as Notice
    expect(visibleNotice(estranho, restrita, participa, withoutRun)).toBeNull()
  })

  test('scope all sees the agents, but not other people conversations', () => {
    const everything: NoticeView = { ...restrita, tudo: true, ve: () => true, auditoria: true }
    expect(
      visibleNotice(using('memoria', 'memoria', { agenteId: 'ag-outro' }), everything, participa, withoutRun),
    ).not.toBeNull()
    expect(visibleNotice(msg('c-outra'), everything, participa, withoutRun)).toBeNull()
  })
})
