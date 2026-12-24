import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { pastaDoAgente } from '@broto/engine'
import type { Notice } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { type NoticeView, visibleDelivery, visibleNotice } from './visibleNotice'

const dir = temporaryFolder('broto-entrega-escopo-')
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
  return async (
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
}

/** Uma entrega com arquivo de verdade na pasta do agente. */
const entrega = (ws: string, agenteId: string, execucaoId: string | null, titulo: string) => {
  const pasta = pastaDoAgente(cfg.DATA_DIR, agenteId)
  mkdirSync(pasta, { recursive: true })
  const caminho = `${titulo}.txt`
  writeFileSync(join(pasta, caminho), `conteudo de ${titulo}`)
  return banco.createDelivery({
    workspaceId: ws,
    agenteId,
    execucaoId,
    titulo,
    formato: 'txt',
    caminho,
    tamanho: 10,
  })
}

describe('deliveries and stopping a run respect scope and conversation (#675)', () => {
  const ana = navegador()
  const bia = navegador()
  let ws = ''
  let biaId = ''
  let agenteId = ''
  let dmAnaId = ''

  beforeAll(async () => {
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
    dmAnaId = dm.id
    agenteId = dm.agenteId ?? estado.agentes[0].id
    // a Bia vê o agente: sem a regra da conversa, veria tudo
    expect((await bia('GET', `/api/w/${ws}`)).dados.agentes.some((a: Json) => a.id === agenteId)).toBe(true)
  })

  test('file, pin and lists: Ana DM delivery does not reach Bia', async () => {
    const e = banco.createRun({ workspaceId: ws, agenteId, conversaId: dmAnaId, pedido: 'p' })
    const doc = entrega(ws, agenteId, e.id, 'RELATORIO-DA-ANA')
    const solta = entrega(ws, agenteId, null, 'ENTREGA-DE-ROTINA')

    expect((await bia('GET', `/api/w/${ws}/deliveries/${doc.id}/file`)).status).toBe(404)
    expect((await bia('POST', `/api/w/${ws}/deliveries/${doc.id}/pin`, { fixada: true })).status).toBe(404)
    expect(banco.delivery(doc.id)?.fixada).toBe(false)
    const listasBia = JSON.stringify([
      (await bia('GET', `/api/w/${ws}/deliveries`)).dados,
      (await bia('GET', `/api/w/${ws}/home`)).dados.entregas,
      (await bia('GET', `/api/w/${ws}/inbox`)).dados,
    ])
    expect(listasBia).not.toContain('RELATORIO-DA-ANA')
    expect(listasBia).toContain('ENTREGA-DE-ROTINA')
    // sem conversa (rotina, tarefa), quem vê o agente baixa
    expect((await bia('GET', `/api/w/${ws}/deliveries/${solta.id}/file`)).status).toBe(200)

    // a Ana participa: baixa, fixa e vê na lista
    const r = await ana('GET', `/api/w/${ws}/deliveries/${doc.id}/file`)
    expect(r.status).toBe(200)
    expect((await ana('POST', `/api/w/${ws}/deliveries/${doc.id}/pin`, { fixada: true })).status).toBe(200)
    expect(JSON.stringify((await ana('GET', `/api/w/${ws}/deliveries`)).dados)).toContain('RELATORIO-DA-ANA')
  })

  test('whoever decides the agent requests downloads the delivery of someone else DM', async () => {
    // DM da Bia com o agente; a Ana não participa, mas é dona e decide os pedidos
    const dmBia = banco.createConversation(ws, 'direct', 'bia', [
      { tipo: 'person', id: biaId },
      { tipo: 'agent', id: agenteId },
    ])
    const e = banco.createRun({ workspaceId: ws, agenteId, conversaId: dmBia.id, pedido: 'p' })
    const doc = entrega(ws, agenteId, e.id, 'DA-BIA')
    expect((await ana('GET', `/api/w/${ws}/deliveries/${doc.id}/file`)).status).toBe(200)
    expect((await bia('GET', `/api/w/${ws}/deliveries/${doc.id}/file`)).status).toBe(200)
  })

  test('deleted run: the delivery stays only for whoever decides the requests', async () => {
    // entrega não tem chave estrangeira para a execução; sem ela, não dá para saber a conversa
    const doc = entrega(ws, agenteId, 'execucao-que-sumiu', 'SEM-EXECUCAO')
    expect((await bia('GET', `/api/w/${ws}/deliveries/${doc.id}/file`)).status).toBe(404)
    expect((await bia('POST', `/api/w/${ws}/deliveries/${doc.id}/pin`, { fixada: true })).status).toBe(404)
    const listasBia = JSON.stringify([
      (await bia('GET', `/api/w/${ws}/deliveries`)).dados,
      (await bia('GET', `/api/w/${ws}/inbox`)).dados,
    ])
    expect(listasBia).not.toContain('SEM-EXECUCAO')
    // a Ana é dona do agente e decide os pedidos dele
    expect((await ana('GET', `/api/w/${ws}/deliveries/${doc.id}/file`)).status).toBe(200)
  })

  test('stopping the run of someone else DM gives 404; whoever takes part stops it', async () => {
    const e = banco.createRun({ workspaceId: ws, agenteId, conversaId: dmAnaId, pedido: 'p' })
    expect((await bia('POST', `/api/w/${ws}/runs/${e.id}/stop`)).status).toBe(404)
    expect(banco.getRun(e.id)?.estado).not.toBe('cancelada')
    expect((await ana('POST', `/api/w/${ws}/runs/${e.id}/stop`)).status).toBeLessThan(300)
  })

  test('agent outside the scope: file, pin and stop give 404', async () => {
    const setor = await ana('POST', `/api/w/${ws}/departments`, { nome: 'Financeiro' })
    const novo = await ana('POST', `/api/w/${ws}/agents`, {
      nome: 'Fausto',
      funcao: 'contas',
      setorId: setor.dados.id,
    })
    const fausto: string = (novo.dados.agente ?? novo.dados).id
    expect(
      (await ana('PATCH', `/api/w/${ws}/members/${biaId}`, { escopo: 'setores', setores: [] })).status,
    ).toBeLessThan(300)
    const doc = entrega(ws, fausto, null, 'CONTAS-DO-MES')
    const e = banco.createRun({ workspaceId: ws, agenteId: fausto, conversaId: null, pedido: 'p' })
    expect((await bia('GET', `/api/w/${ws}/deliveries/${doc.id}/file`)).status).toBe(404)
    expect((await bia('POST', `/api/w/${ws}/deliveries/${doc.id}/pin`, { fixada: true })).status).toBe(404)
    expect((await bia('POST', `/api/w/${ws}/runs/${e.id}/stop`)).status).toBe(404)
    expect(JSON.stringify((await bia('GET', `/api/w/${ws}/deliveries`)).dados)).not.toContain('CONTAS-DO-MES')
  })
})

describe('visibleDelivery and the delivery notice in /events (#675)', () => {
  const v: NoticeView = {
    pessoaId: 'p',
    tudo: false,
    ve: (id) => id === 'ag-meu',
    setores: new Set(),
    auditoria: false,
    decide: () => false,
  }
  const participa = (id: string) => id === 'conv-minha'
  const execucoes: Record<string, string | null> = {
    'ex-minha': 'conv-minha',
    'ex-alheia': 'conv-alheia',
    'ex-rotina': null,
  }
  // undefined: a execução foi apagada
  const conversaDe = (id: string) => (id in execucoes ? execucoes[id] : undefined)
  const ent = (agenteId: string, execucaoId: string | null) => ({ agenteId, execucaoId })

  test('deleted run: only whoever decides', () => {
    expect(visibleDelivery(ent('ag-meu', 'ex-apagada'), v, participa, conversaDe)).toBe(false)
    expect(
      visibleDelivery(ent('ag-meu', 'ex-apagada'), { ...v, decide: () => true }, participa, conversaDe),
    ).toBe(true)
    expect(visibleDelivery(ent('ag-meu', 'ex-rotina'), v, participa, conversaDe)).toBe(true)
  })

  test('rule', () => {
    expect(visibleDelivery(ent('ag-meu', 'ex-minha'), v, participa, conversaDe)).toBe(true)
    expect(visibleDelivery(ent('ag-meu', null), v, participa, conversaDe)).toBe(true)
    expect(visibleDelivery(ent('ag-meu', 'ex-alheia'), v, participa, conversaDe)).toBe(false)
    expect(visibleDelivery(ent('ag-outro', null), v, participa, conversaDe)).toBe(false)
    expect(
      visibleDelivery(ent('ag-meu', 'ex-alheia'), { ...v, decide: () => true }, participa, conversaDe),
    ).toBe(true)
  })

  test('delivery notice of someone else conversation does not pass', () => {
    const aviso = (execucaoId: string | null): Notice => ({
      tipo: 'entrega',
      entrega: {
        id: 'e1',
        workspaceId: 'w',
        agenteId: 'ag-meu',
        execucaoId,
        titulo: 'T',
        formato: 'txt',
        caminho: 'a.txt',
        tamanho: 1,
        fixada: false,
        criadoEm: 0,
      },
    })
    expect(visibleNotice(aviso('ex-alheia'), v, participa, conversaDe)).toBeNull()
    expect(visibleNotice(aviso('ex-minha'), v, participa, conversaDe)).not.toBeNull()
    expect(visibleNotice(aviso(null), v, participa, conversaDe)).not.toBeNull()
  })
})
