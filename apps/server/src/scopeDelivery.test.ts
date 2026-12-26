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
  return async (method: string, path: string, body?: unknown): Promise<{ status: number; dados: Json }> => {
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
}

/** Uma entrega com arquivo de verdade na pasta do agente. */
const delivery = (ws: string, agentId: string, runId: string | null, title: string) => {
  const folder = pastaDoAgente(cfg.DATA_DIR, agentId)
  mkdirSync(folder, { recursive: true })
  const path = `${title}.txt`
  writeFileSync(join(folder, path), `conteudo de ${title}`)
  return database.createDelivery({
    workspaceId: ws,
    agenteId: agentId,
    execucaoId: runId,
    titulo: title,
    formato: 'txt',
    caminho: path,
    tamanho: 10,
  })
}

describe('deliveries and stopping a run respect scope and conversation (#675)', () => {
  const ana = browser()
  const bia = browser()
  let ws = ''
  let biaId = ''
  let agentId = ''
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
    const state = (await ana('GET', `/api/w/${ws}`)).dados
    const dm = state.conversas.find((c: Json) => c.tipo !== 'channel')
    dmAnaId = dm.id
    agentId = dm.agenteId ?? state.agentes[0].id
    // a Bia vê o agente: sem a regra da conversa, veria tudo
    expect((await bia('GET', `/api/w/${ws}`)).dados.agentes.some((a: Json) => a.id === agentId)).toBe(true)
  })

  test('file, pin and lists: Ana DM delivery does not reach Bia', async () => {
    const e = database.createRun({ workspaceId: ws, agenteId: agentId, conversaId: dmAnaId, pedido: 'p' })
    const doc = delivery(ws, agentId, e.id, 'RELATORIO-DA-ANA')
    const drop = delivery(ws, agentId, null, 'ENTREGA-DE-ROTINA')

    expect((await bia('GET', `/api/w/${ws}/deliveries/${doc.id}/file`)).status).toBe(404)
    expect((await bia('POST', `/api/w/${ws}/deliveries/${doc.id}/pin`, { fixada: true })).status).toBe(404)
    expect(database.delivery(doc.id)?.fixada).toBe(false)
    const biaLists = JSON.stringify([
      (await bia('GET', `/api/w/${ws}/deliveries`)).dados,
      (await bia('GET', `/api/w/${ws}/home`)).dados.entregas,
      (await bia('GET', `/api/w/${ws}/inbox`)).dados,
    ])
    expect(biaLists).not.toContain('RELATORIO-DA-ANA')
    expect(biaLists).toContain('ENTREGA-DE-ROTINA')
    // sem conversa (rotina, tarefa), quem vê o agente baixa
    expect((await bia('GET', `/api/w/${ws}/deliveries/${drop.id}/file`)).status).toBe(200)

    // a Ana participa: baixa, fixa e vê na lista
    const r = await ana('GET', `/api/w/${ws}/deliveries/${doc.id}/file`)
    expect(r.status).toBe(200)
    expect((await ana('POST', `/api/w/${ws}/deliveries/${doc.id}/pin`, { fixada: true })).status).toBe(200)
    expect(JSON.stringify((await ana('GET', `/api/w/${ws}/deliveries`)).dados)).toContain('RELATORIO-DA-ANA')
  })

  test('whoever decides the agent requests downloads the delivery of someone else DM', async () => {
    // DM da Bia com o agente; a Ana não participa, mas é dona e decide os pedidos
    const dmBia = database.createConversation(ws, 'direct', 'bia', [
      { tipo: 'person', id: biaId },
      { tipo: 'agent', id: agentId },
    ])
    const e = database.createRun({ workspaceId: ws, agenteId: agentId, conversaId: dmBia.id, pedido: 'p' })
    const doc = delivery(ws, agentId, e.id, 'DA-BIA')
    expect((await ana('GET', `/api/w/${ws}/deliveries/${doc.id}/file`)).status).toBe(200)
    expect((await bia('GET', `/api/w/${ws}/deliveries/${doc.id}/file`)).status).toBe(200)
  })

  test('deleted run: the delivery stays only for whoever decides the requests', async () => {
    // entrega não tem chave estrangeira para a execução; sem ela, não dá para saber a conversa
    const doc = delivery(ws, agentId, 'execucao-que-sumiu', 'SEM-EXECUCAO')
    expect((await bia('GET', `/api/w/${ws}/deliveries/${doc.id}/file`)).status).toBe(404)
    expect((await bia('POST', `/api/w/${ws}/deliveries/${doc.id}/pin`, { fixada: true })).status).toBe(404)
    const biaLists = JSON.stringify([
      (await bia('GET', `/api/w/${ws}/deliveries`)).dados,
      (await bia('GET', `/api/w/${ws}/inbox`)).dados,
    ])
    expect(biaLists).not.toContain('SEM-EXECUCAO')
    // a Ana é dona do agente e decide os pedidos dele
    expect((await ana('GET', `/api/w/${ws}/deliveries/${doc.id}/file`)).status).toBe(200)
  })

  test('stopping the run of someone else DM gives 404; whoever takes part stops it', async () => {
    const e = database.createRun({ workspaceId: ws, agenteId: agentId, conversaId: dmAnaId, pedido: 'p' })
    expect((await bia('POST', `/api/w/${ws}/runs/${e.id}/stop`)).status).toBe(404)
    expect(database.getRun(e.id)?.estado).not.toBe('cancelada')
    expect((await ana('POST', `/api/w/${ws}/runs/${e.id}/stop`)).status).toBeLessThan(300)
  })

  test('asking again: only a stopped request from a person, and only for who sees the conversation', async () => {
    const e = database.createRun({ workspaceId: ws, agenteId: agentId, conversaId: dmAnaId, pedido: 'p' })
    expect((await ana('POST', `/api/w/${ws}/runs/${e.id}/again`)).status).toBe(400)
    await ana('POST', `/api/w/${ws}/runs/${e.id}/stop`)
    expect(database.messages(dmAnaId).at(-1)?.partes[0]).toMatchObject({ tipo: 'stopped', runId: e.id })
    expect((await bia('POST', `/api/w/${ws}/runs/${e.id}/again`)).status).toBe(404)
    const again = await ana('POST', `/api/w/${ws}/runs/${e.id}/again`)
    expect(again.status).toBe(201)
    expect(again.dados).toMatchObject({ pedido: 'p', conversaId: dmAnaId })
    const outside = database.createRun({
      workspaceId: ws,
      agenteId: agentId,
      conversaId: dmAnaId,
      pedido: 'p',
      outsideOrigin: true,
    })
    await ana('POST', `/api/w/${ws}/runs/${outside.id}/stop`)
    expect((await ana('POST', `/api/w/${ws}/runs/${outside.id}/again`)).status).toBe(400)
  })

  test('asking again: only once, only by who asked, never for background work or archived channels', async () => {
    const anaId = database.participants(dmAnaId).find((x) => x.tipo === 'person')?.id ?? ''
    const channel = database.createConversation(ws, 'channel', 'pedidos', [
      { tipo: 'person', id: anaId },
      { tipo: 'person', id: biaId },
      { tipo: 'agent', id: agentId },
    ])
    const stopped = async (d: { pessoaId: string; segundoPlano?: boolean }) => {
      const e = database.createRun({
        workspaceId: ws,
        agenteId: agentId,
        conversaId: channel.id,
        pedido: 'p',
        ...d,
      })
      await ana('POST', `/api/w/${ws}/runs/${e.id}/stop`)
      return e
    }
    const again = (who: typeof ana, id: string) => who('POST', `/api/w/${ws}/runs/${id}/again`)

    const fromBia = await stopped({ pessoaId: biaId })
    expect((await again(ana, fromBia.id)).status).toBe(403)

    const background = await stopped({ pessoaId: anaId, segundoPlano: true })
    expect((await again(ana, background.id)).status).toBe(400)

    const mine = await stopped({ pessoaId: anaId })
    expect((await again(ana, mine.id)).status).toBe(201)
    expect((await again(ana, mine.id)).status).toBe(409)
    const line = database.messages(channel.id).find((m) => m.execucaoId === mine.id)
    expect(line?.partes[0]).toMatchObject({ tipo: 'stopped', asked: true })

    const late = await stopped({ pessoaId: anaId })
    database.updateConversation(channel.id, { arquivada: true })
    expect((await again(ana, late.id)).status).toBe(409)
  })

  test('asking again from an unanswered run: only who asked, once, without repeating the delivered text', async () => {
    const anaId = database.participants(dmAnaId).find((x) => x.tipo === 'person')?.id ?? ''
    const e = database.createRun({
      workspaceId: ws,
      agenteId: agentId,
      conversaId: dmAnaId,
      pessoaId: anaId,
      pedido: 'p',
    })
    database.updateRun(e.id, { estado: 'ready' })
    const again = (who: typeof ana) => who('POST', `/api/w/${ws}/runs/${e.id}/again`)
    expect((await again(ana)).status).toBe(400)
    database.createMessage({
      conversaId: dmAnaId,
      autorTipo: 'agent',
      autorId: agentId,
      texto: 'half of the report',
      execucaoId: e.id,
      partes: [{ tipo: 'unanswered', runId: e.id, agentId, askerId: anaId, cut: true }],
    })
    expect((await again(bia)).status).toBe(404)
    const first = await again(ana)
    expect(first.status).toBe(201)
    expect(first.dados.pedido).toBe('p')
    expect(JSON.stringify(database.history(first.dados.id))).toContain('half of the report')
    expect((await again(ana)).status).toBe(409)
  })

  test('asking again after a provider failure: once, and not for other account failures', async () => {
    const anaId = database.participants(dmAnaId).find((x) => x.tipo === 'person')?.id ?? ''
    const failed = (codigo: string) => {
      const e = database.createRun({
        workspaceId: ws,
        agenteId: agentId,
        conversaId: dmAnaId,
        pessoaId: anaId,
        pedido: 'p',
      })
      database.updateRun(e.id, {
        estado: 'failed',
        historico: [
          {
            papel: 'assistente',
            texto: '',
            chamadas: [{ id: 'c1', nome: 'send_message', argumentos: { texto: 'report sent' } }],
          },
          { papel: 'ferramenta', resultados: [{ chamadaId: 'c1', nome: 'send_message', conteudo: 'ok' }] },
        ],
      })
      database.createMessage({
        conversaId: dmAnaId,
        autorTipo: 'agent',
        autorId: agentId,
        texto: '',
        execucaoId: e.id,
        partes: [{ tipo: 'error', texto: 'x', codigo, runId: e.id, askerId: anaId }],
      })
      return () => ana('POST', `/api/w/${ws}/runs/${e.id}/again`)
    }
    expect((await failed('credito_esgotado')()).status).toBe(400)
    const again = failed('falha_do_provedor')
    const first = await again()
    expect(first.status).toBe(201)
    const carried = JSON.stringify(database.history(first.dados.id))
    expect(carried).toContain('Do not repeat them')
    expect(carried).toContain('report sent')
    expect((await again()).status).toBe(409)
  })

  test('agent outside the scope: file, pin and stop give 404', async () => {
    const department = await ana('POST', `/api/w/${ws}/departments`, { nome: 'Financeiro' })
    const fresh = await ana('POST', `/api/w/${ws}/agents`, {
      nome: 'Fausto',
      funcao: 'contas',
      setorId: department.dados.id,
    })
    const fausto: string = (fresh.dados.agente ?? fresh.dados).id
    expect(
      (await ana('PATCH', `/api/w/${ws}/members/${biaId}`, { escopo: 'setores', setores: [] })).status,
    ).toBeLessThan(300)
    const doc = delivery(ws, fausto, null, 'CONTAS-DO-MES')
    const e = database.createRun({ workspaceId: ws, agenteId: fausto, conversaId: null, pedido: 'p' })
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
    routineAgent: () => null,
  }
  const participa = (id: string) => id === 'conv-minha'
  const runs: Record<string, string | null> = {
    'ex-minha': 'conv-minha',
    'ex-alheia': 'conv-alheia',
    'ex-rotina': null,
  }
  // undefined: a execução foi apagada
  const conversationOf = (id: string) => (id in runs ? runs[id] : undefined)
  const entry = (agentId: string, runId: string | null) => ({ agenteId: agentId, execucaoId: runId })

  test('deleted run: only whoever decides', () => {
    expect(visibleDelivery(entry('ag-meu', 'ex-apagada'), v, participa, conversationOf)).toBe(false)
    expect(
      visibleDelivery(entry('ag-meu', 'ex-apagada'), { ...v, decide: () => true }, participa, conversationOf),
    ).toBe(true)
    expect(visibleDelivery(entry('ag-meu', 'ex-rotina'), v, participa, conversationOf)).toBe(true)
  })

  test('rule', () => {
    expect(visibleDelivery(entry('ag-meu', 'ex-minha'), v, participa, conversationOf)).toBe(true)
    expect(visibleDelivery(entry('ag-meu', null), v, participa, conversationOf)).toBe(true)
    expect(visibleDelivery(entry('ag-meu', 'ex-alheia'), v, participa, conversationOf)).toBe(false)
    expect(visibleDelivery(entry('ag-outro', null), v, participa, conversationOf)).toBe(false)
    expect(
      visibleDelivery(entry('ag-meu', 'ex-alheia'), { ...v, decide: () => true }, participa, conversationOf),
    ).toBe(true)
  })

  test('delivery notice of someone else conversation does not pass', () => {
    const notice = (runId: string | null): Notice => ({
      tipo: 'entrega',
      entrega: {
        id: 'e1',
        workspaceId: 'w',
        agenteId: 'ag-meu',
        execucaoId: runId,
        titulo: 'T',
        formato: 'txt',
        caminho: 'a.txt',
        tamanho: 1,
        fixada: false,
        criadoEm: 0,
      },
    })
    expect(visibleNotice(notice('ex-alheia'), v, participa, conversationOf)).toBeNull()
    expect(visibleNotice(notice('ex-minha'), v, participa, conversationOf)).not.toBeNull()
    expect(visibleNotice(notice(null), v, participa, conversationOf)).not.toBeNull()
  })
})
