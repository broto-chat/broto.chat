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
const banco = new Db()

beforeAll(async () => {
  app = createApp({ config: cfg, db: banco, cifra: await createCipher('z'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const navegador = () => {
  let cookie = ''
  const pede = async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
  ): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    return {
      status: r.status,
      dados: (r.headers.get('content-type') ?? '').includes('json') ? await r.json() : null,
    }
  }
  /** Abre o /eventos e devolve uma função que lê até achar `ate` (ou o tempo acabar). */
  const ouve = async (ws: string, ultimoId?: string) => {
    const r = await app.app.request(`/api/w/${ws}/events`, {
      headers: { cookie, ...(ultimoId ? { 'last-event-id': ultimoId } : {}) },
    })
    expect(r.status).toBe(200)
    const leitor = (r.body as ReadableStream<Uint8Array>).getReader()
    const dec = new TextDecoder()
    let texto = ''
    const le = async (ate: string, ms = 5000) => {
      const fim = Date.now() + ms
      while (!texto.includes(ate) && Date.now() < fim) {
        const x = await Promise.race([leitor.read(), Bun.sleep(fim - Date.now()).then(() => null)])
        if (!x || x.done) break
        texto += dec.decode(x.value)
      }
      return texto
    }
    return { le, fecha: () => leitor.cancel() }
  }
  return Object.assign(pede, { ouve })
}

describe('/events only delivers what the person sees (#593)', () => {
  const ana = navegador()
  const bia = navegador()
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
    const estado = (await ana('GET', `/api/w/${ws}`)).dados
    const dm = estado.conversas.find((c: Json) => c.tipo !== 'channel')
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

    const daAna = await sseAna.le('"tipo":"escopo"')
    const daBia = await sseBia.le('geral-dois')
    await sseAna.fecha()
    await sseBia.fecha()

    expect(daAna).toContain('SEGREDO-DA-DM')
    expect(daBia).toContain('geral-dois')
    expect(daBia).not.toContain('SEGREDO-DA-DM')
    expect(daBia).not.toContain(dm.id)
    expect(daBia).not.toContain('"tipo":"escopo"')
    expect(daAna).toContain('"tipo":"escopo"')
  })

  test('run and approval request of the DM of A reach B only with id, state and agent (#662)', async () => {
    const estado = (await ana('GET', `/api/w/${ws}`)).dados
    const dm = estado.conversas.find((c: Json) => c.tipo !== 'channel')
    const agenteId: string = dm.agenteId ?? estado.agentes[0].id
    // a Bia vê o agente: sem a regra, receberia o pedido inteiro
    expect((await bia('GET', `/api/w/${ws}`)).dados.agentes.some((a: Json) => a.id === agenteId)).toBe(true)

    const e = banco.createRun({
      workspaceId: ws,
      agenteId,
      conversaId: dm.id,
      pedido: 'PEDIDO-SECRETO',
      titulo: 'TITULO-SECRETO',
    })
    const ap = banco.createApproval({
      workspaceId: ws,
      execucaoId: e.id,
      agenteId,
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
    app.central.notify(ws, { tipo: 'aprovacao', aprovacao: ap })
    const daAna = await sseAna.le('RESUMO-SECRETO')
    const daBia = await sseBia.le(`"id":"${ap.id}"`)
    await sseAna.fecha()
    await sseBia.fecha()

    // Ana participa e decide: recebe tudo
    expect(daAna).toContain('PEDIDO-SECRETO')
    expect(daAna).toContain('RESUMO-SECRETO')
    // Bia: o aviso chega (a lista dela fica certa), sem nada da conversa
    expect(daBia).toContain(e.id)
    expect(daBia).toContain(ap.id)
    expect(daBia).toContain('"reservada":true')
    for (const s of ['SECRETO', dm.id]) expect(daBia).not.toContain(s)

    // REST, com a mesma regra
    const textoBia = JSON.stringify([
      (await bia('GET', `/api/w/${ws}/runs`)).dados,
      (await bia('GET', `/api/w/${ws}/approvals`)).dados,
      (await bia('GET', `/api/w/${ws}`)).dados.aprovacoes,
      (await bia('GET', `/api/w/${ws}/home`)).dados.ativas,
      (await bia('GET', `/api/w/${ws}/agents/${agenteId}`)).dados.execucoes,
    ])
    expect(textoBia).toContain(e.id)
    expect(textoBia).toContain(ap.id)
    for (const s of ['SECRETO', dm.id]) expect(textoBia).not.toContain(s)
    expect((await bia('GET', `/api/w/${ws}/runs/${e.id}/detail`)).status).toBe(404)

    const aprovacoesAna = (await ana('GET', `/api/w/${ws}/approvals`)).dados
    expect(aprovacoesAna.find((x: Json) => x.id === ap.id).resumo).toBe('RESUMO-SECRETO')
    expect((await ana('GET', `/api/w/${ws}/runs/${e.id}/detail`)).status).toBe(200)
  })

  test('whoever decides the request sees it whole even outside the conversation (#662)', async () => {
    // uma DM da Bia com o agente: a Ana não participa, mas é dona e decide os pedidos
    const agenteId: string = (await ana('GET', `/api/w/${ws}`)).dados.agentes[0].id
    const dmBia = banco.createConversation(ws, 'direct', 'bia', [
      { tipo: 'person', id: biaId },
      { tipo: 'agent', id: agenteId },
    ])
    expect((await ana('GET', `/api/w/${ws}/conversations/${dmBia.id}`)).status).toBe(404)
    const e = banco.createRun({ workspaceId: ws, agenteId, conversaId: dmBia.id, pedido: 'DA-BIA' })
    const ap = banco.createApproval({
      workspaceId: ws,
      execucaoId: e.id,
      agenteId,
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
    const lista = (await ana('GET', `/api/w/${ws}/approvals`)).dados
    expect(lista.find((x: Json) => x.id === ap.id).resumo).toBe('RESUMO-DA-BIA')
    // a execução não é pedido de ok: fica reservada para quem não está na conversa
    const execs = (await ana('GET', `/api/w/${ws}/runs`)).dados
    expect(JSON.stringify(execs)).not.toContain('DA-BIA')
  })

  test('memories and agent screen outside the scope give 404; owner sees (#626)', async () => {
    // agente num setor da Ana; a Bia (restrita aos setores dela, sem nenhum) não vê
    const setor = await ana('POST', `/api/w/${ws}/departments`, { nome: 'Financeiro' })
    expect(setor.status).toBeLessThan(300)
    const novo = await ana('POST', `/api/w/${ws}/agents`, {
      nome: 'Fausto',
      funcao: 'contas',
      setorId: setor.dados.id,
    })
    expect(novo.status).toBeLessThan(300)
    const agenteId: string = (novo.dados.agente ?? novo.dados).id
    banco.createMemory({ workspaceId: ws, agenteId, texto: 'MEMORIA-RESTRITA', origem: 'person' })
    expect(
      (await ana('PATCH', `/api/w/${ws}/members/${biaId}`, { escopo: 'setores', setores: [] })).status,
    ).toBeLessThan(300)
    expect((await bia('GET', `/api/w/${ws}`)).dados.agentes.some((a: Json) => a.id === agenteId)).toBe(false)

    const maquinaId = banco.createMachine(
      { workspaceId: ws, nome: 'mac', tipo: 'connected' },
      'hash-de-teste',
    ).id
    const memBia = await bia('GET', `/api/w/${ws}/agents/${agenteId}/memories`)
    expect(memBia.status).toBe(404)
    expect(JSON.stringify(memBia.dados)).not.toContain('MEMORIA-RESTRITA')
    const memAna = await ana('GET', `/api/w/${ws}/agents/${agenteId}/memories`)
    expect(memAna.status).toBe(200)
    expect(JSON.stringify(memAna.dados)).toContain('MEMORIA-RESTRITA')
    for (const fim of ['', '/uso', '/foto', '/miniatura'])
      expect((await bia('GET', `/api/w/${ws}/machines/${maquinaId}/screen/${agenteId}${fim}`)).status).toBe(
        404,
      )
    expect((await ana('GET', `/api/w/${ws}/machines/${maquinaId}/screen/${agenteId}`)).status).toBe(200)
    expect((await ana('GET', `/api/w/${ws}/machines/${maquinaId}/screen/${agenteId}/usage`)).status).toBe(200)
    // máquina desligada: a miniatura não liga nada e devolve vazio (a página mostra o repouso)
    expect((await ana('GET', `/api/w/${ws}/machines/${maquinaId}/screen/${agenteId}/thumbnail`)).status).toBe(
      204,
    )
    // volta a Bia ao escopo de antes
    await ana('PATCH', `/api/w/${ws}/members/${biaId}`, { escopo: null })
  })

  test('reconnecting with Last-Event-ID resends what was missed through the same filter; odd id asks to reload (#694)', async () => {
    const estado = (await ana('GET', `/api/w/${ws}`)).dados
    const dm = estado.conversas.find((c: Json) => c.tipo !== 'channel')
    const sse = await bia.ouve(ws)
    await sse.le('pronto')
    app.central.notify(ws, { tipo: 'escopo', conversaId: dm.id, agenteId: 'ag' })
    const geral = await ana('POST', `/api/w/${ws}/conversations`, { nome: 'canal-retoma-1' })
    expect(geral.status).toBe(201)
    const vistos = await sse.le('canal-retoma-1')
    await sse.fecha()
    const bloco = vistos.split('\n\n').find((x) => x.includes('canal-retoma-1')) ?? ''
    const id1 = /^id: (\S+)$/m.exec(bloco)?.[1] ?? ''
    expect(id1).not.toBe('')
    // a Bia "caiu" depois do canal 1; enquanto isso saem um aviso reservado e um canal 2
    app.central.notify(ws, { tipo: 'escopo', conversaId: dm.id, agenteId: 'ag' })
    expect((await ana('POST', `/api/w/${ws}/conversations`, { nome: 'canal-retoma-2' })).status).toBe(201)
    const volta = await bia.ouve(ws, id1)
    const texto = await volta.le('canal-retoma-2')
    await volta.fecha()
    expect(texto).toContain('canal-retoma-2')
    expect(texto).not.toContain('canal-retoma-1')
    expect(texto).not.toContain('"tipo":"escopo"')
    expect(texto).not.toContain(dm.id)
    expect(texto).not.toContain('recarregue')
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
    const novo = await ana('POST', `/api/w/${ws}/vault`, { tipo: 'chave', nome: 'CHAVE_DEPOIS', valor: 'x' })
    expect(novo.status).toBe(201)

    const daAna = await sseAna.le('CHAVE_DEPOIS')
    const daBia = await sseBia.le('CHAVE_DEPOIS', 1500)
    await sseAna.fecha()
    await sseBia.fecha()
    expect(daAna).toContain('CHAVE_DEPOIS')
    expect(daBia).not.toContain('CHAVE_DEPOIS')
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
  }
  const participa = (id: string) => (id === 'c-minha' ? true : id === 'c-apagada' ? null : false)
  const semExecucao = () => null
  const msg = (conversaId: string) =>
    ({ tipo: 'mensagem', conversaId, mensagem: { conversaId } }) as unknown as Notice
  const com = (tipo: string, chave: string, x: object) => ({ tipo, [chave]: x }) as unknown as Notice

  test('message and conversation only for whoever takes part', () => {
    expect(visibleNotice(msg('c-minha'), restrita, participa, semExecucao)).not.toBeNull()
    expect(visibleNotice(msg('c-outra'), restrita, participa, semExecucao)).toBeNull()
    expect(
      visibleNotice(
        com('conversa', 'conversa', { id: 'c-outra', nome: 'x' }),
        restrita,
        participa,
        semExecucao,
      ),
    ).toBeNull()
    expect(
      visibleNotice(com('conversa', 'conversa', { id: 'c-minha' }), restrita, participa, semExecucao),
    ).not.toBeNull()
  })

  test('deleted channel goes to everyone, without name or description', () => {
    const a = {
      tipo: 'conversa',
      removida: true,
      conversa: { id: 'c-apagada', nome: 'segredo', descricao: 'd' },
    }
    const r = visibleNotice(a as unknown as Notice, restrita, participa, semExecucao) as Json
    expect(r.conversa.id).toBe('c-apagada')
    expect(JSON.stringify(r)).not.toContain('segredo')
    // removida de uma conversa que ainda existe e a pessoa não participa: nada
    expect(
      visibleNotice(
        { ...a, conversa: { id: 'c-outra' } } as unknown as Notice,
        restrita,
        participa,
        semExecucao,
      ),
    ).toBeNull()
  })

  test('conversation scope only for whoever takes part', () => {
    const esc = (conversaId: string) => ({ tipo: 'escopo', conversaId, agenteId: 'ag-meu' }) as Notice
    expect(visibleNotice(esc('c-minha'), restrita, participa, semExecucao)).not.toBeNull()
    expect(visibleNotice(esc('c-outra'), restrita, participa, semExecucao)).toBeNull()
    expect(visibleNotice(esc('c-apagada'), restrita, participa, semExecucao)).toBeNull()
    const deOutroAgente = { tipo: 'escopo', conversaId: 'c-minha', agenteId: 'ag-outro' } as Notice
    expect(visibleNotice(deOutroAgente, restrita, participa, semExecucao)).toBeNull()
  })

  test('the rest follows the agent scope, like the routes', () => {
    const casos: [Notice, boolean][] = [
      [com('memoria', 'memoria', { agenteId: 'ag-outro' }), false],
      [com('memoria', 'memoria', { agenteId: 'ag-meu' }), true],
      [com('aprovacao', 'aprovacao', { agenteId: 'ag-outro' }), false],
      [com('execucao', 'execucao', { agenteId: 'ag-outro' }), false],
      [com('entrega', 'entrega', { agenteId: 'ag-outro' }), false],
      [com('tela', 'tela', { agenteId: 'ag-outro' }), false],
      [{ tipo: 'tela_uso', maquinaId: 'm', agenteId: 'ag-outro', em: 1 }, false],
      [com('delegacao', 'delegacao', { deAgenteId: 'ag-outro', paraAgenteId: 'ag-meu' }), true],
      [com('delegacao', 'delegacao', { deAgenteId: 'ag-outro', paraAgenteId: 'ag-x' }), false],
      [com('tarefa', 'tarefa', { agenteId: null }), true],
      [com('pagina', 'pagina', { setorId: 's2' }), false],
      [com('pagina', 'pagina', { setorId: 's1' }), true],
      [com('mudanca', 'mudanca', { alvoTipo: 'agente', alvoId: 'ag-outro' }), false],
      [com('mudanca', 'mudanca', { alvoTipo: 'pessoa', alvoId: 'p1' }), true],
      [com('cofre', 'item', { id: 'k' }), true],
      [{ tipo: 'membros' }, true],
    ]
    for (const [a, ok] of casos)
      expect([a.tipo, visibleNotice(a, restrita, participa, semExecucao) !== null]).toEqual([a.tipo, ok])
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
    const r = visibleNotice(com('execucao', 'execucao', ex), restrita, participa, semExecucao) as Json
    expect(r.execucao).toMatchObject({ id: 'e1', agenteId: 'ag-meu', estado: 'running', reservada: true })
    expect(JSON.stringify(r)).not.toContain('SEGREDO')
    expect(JSON.stringify(r)).not.toContain('c-outra')
    const minha = visibleNotice(
      com('execucao', 'execucao', { ...ex, conversaId: 'c-minha' }),
      restrita,
      participa,
      semExecucao,
    ) as Json
    expect(minha.execucao.pedido).toBe('X-SEGREDO')
    const semConversa = visibleNotice(
      com('execucao', 'execucao', { ...ex, conversaId: null }),
      restrita,
      participa,
      semExecucao,
    ) as Json
    expect(semConversa.execucao.reservada).toBeUndefined()

    const ap = {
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
    const ra = visibleNotice(com('aprovacao', 'aprovacao', ap), restrita, participa, semExecucao) as Json
    expect(ra.aprovacao).toMatchObject({ id: 'a1', agenteId: 'ag-meu', estado: 'pending', reservada: true })
    expect(JSON.stringify(ra)).not.toContain('SEGREDO')
    const decide: NoticeView = { ...restrita, decide: (id) => id === 'ag-outro' || id === 'ag-meu' }
    expect(
      (visibleNotice(com('aprovacao', 'aprovacao', ap), decide, participa, semExecucao) as Json).aprovacao
        .resumo,
    ).toBe('X-SEGREDO')
    // quem decide recebe o pedido mesmo de agente fora do escopo dele
    expect(
      visibleNotice(
        com('aprovacao', 'aprovacao', { ...ap, agenteId: 'ag-outro' }),
        decide,
        participa,
        semExecucao,
      ),
    ).not.toBeNull()
  })

  test('scheduled message only for who wrote it; meeting and its notices only for who recorded it', () => {
    const tudo: NoticeView = { ...restrita, tudo: true, ve: () => true, auditoria: true }
    const de = (pessoaId: string): Notice[] => [
      com('agendada', 'agendada', { pessoaId, conversaId: 'c-minha' }),
      com('reuniao', 'reuniao', { pessoaId }),
      { tipo: 'reuniao-trecho', reuniaoId: 'r', pessoaId, trecho: {} } as unknown as Notice,
      { tipo: 'reuniao-transcricao', reuniaoId: 'r', pessoaId, trechos: null } as Notice,
      { tipo: 'reuniao-comecando', pessoaId, evento: {} } as unknown as Notice,
    ]
    for (const a of de('p1'))
      expect([a.tipo, visibleNotice(a, restrita, participa, semExecucao) !== null]).toEqual([a.tipo, true])
    for (const a of de('p2'))
      expect([a.tipo, visibleNotice(a, tudo, participa, semExecucao) !== null]).toEqual([a.tipo, false])
  })

  test('deleted department goes to everyone with only the id; live department only to whoever sees it', () => {
    const setor = {
      id: 's2',
      workspaceId: 'w',
      nome: 'S-SEGREDO',
      cor: '#f00',
      responsavelId: 'p9',
      criadoEm: 1,
    }
    const r = visibleNotice(
      { tipo: 'setor', removido: true, setor } as unknown as Notice,
      restrita,
      participa,
      semExecucao,
    ) as Json
    expect(r.setor).toMatchObject({ id: 's2', nome: '', responsavelId: null })
    expect(JSON.stringify(r)).not.toContain('SEGREDO')
    expect(visibleNotice(com('setor', 'setor', setor), restrita, participa, semExecucao)).toBeNull()
    expect(
      visibleNotice(com('setor', 'setor', { ...setor, id: 's1' }), restrita, participa, semExecucao),
    ).not.toBeNull()
  })

  test('the disk lock reaches everyone', () => {
    const disco = { tipo: 'disco', travado: true, desde: 1, livre: 0, total: 1, destravaCom: 1 } as Notice
    expect(visibleNotice(disco, restrita, participa, semExecucao)).toBe(disco)
  })

  test('type outside the list is not delivered', () => {
    const estranho = { tipo: 'broto-prefs', pessoaId: 'p1', prefs: {} } as unknown as Notice
    expect(visibleNotice(estranho, restrita, participa, semExecucao)).toBeNull()
  })

  test('scope all sees the agents, but not other people conversations', () => {
    const tudo: NoticeView = { ...restrita, tudo: true, ve: () => true, auditoria: true }
    expect(
      visibleNotice(com('memoria', 'memoria', { agenteId: 'ag-outro' }), tudo, participa, semExecucao),
    ).not.toBeNull()
    expect(visibleNotice(msg('c-outra'), tudo, participa, semExecucao)).toBeNull()
  })
})
