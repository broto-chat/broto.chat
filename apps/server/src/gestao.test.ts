import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-gestao-srv-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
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
    const tipo = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: tipo.includes('json') ? await r.json() : await r.text() }
  }
}

const dona = navegador()
const caio = navegador()
let ws = ''
let seiva: Json
let teo: Json

describe('history of changes and proposals', () => {
  test('changes through the screen enter the history and can be undone', async () => {
    ws = (await dona('POST', '/api/account/signup', { nome: 'Rita', email: 'rita@g.com', senha: '12345678' }))
      .dados.workspaces[0].id
    const cv = await dona('POST', `/api/w/${ws}/invites`, { email: 'caio@g.com' })
    await caio('POST', '/api/account/signup', {
      nome: 'Caio',
      email: 'caio@g.com',
      senha: '12345678',
      convite: cv.dados.link.split('/convite/')[1],
    })
    seiva = (await dona('GET', `/api/w/${ws}`)).dados.agentes[0]
    teo = (await dona('POST', `/api/w/${ws}/agents`, { nome: 'Teo', funcao: 'Dev' })).dados.agente
    await dona('PATCH', `/api/w/${ws}/agents/${teo.id}`, { funcao: 'Dev e QA', instrucoes: 'Teste tudo.' })
    await dona('PATCH', `/api/w/${ws}`, { ajustes: { linguagem: 'tecnica' } })
    const h = (await dona('GET', `/api/w/${ws}/changes`)).dados
    expect(h.map((m: Json) => `${m.acao}:${m.alvoTipo}`)).toEqual([
      'alterar:workspace',
      'alterar:agente',
      'criar:agente',
      'criar:convite',
    ])
    expect(h[1].antes).toEqual({ funcao: 'Dev', instrucoes: '' })
    // desfazer a função do Teo
    const d = await dona('POST', `/api/w/${ws}/changes/${h[1].id}/undo`)
    expect(d.status).toBe(200)
    const t = (await dona('GET', `/api/w/${ws}/agents`)).dados.find((a: Json) => a.id === teo.id)
    expect(t.funcao).toBe('Dev')
    // desfazer de novo não vale; membro sem permissão não desfaz o ajuste do workspace
    expect((await dona('POST', `/api/w/${ws}/changes/${h[1].id}/undo`)).status).toBe(409)
    expect((await caio('POST', `/api/w/${ws}/changes/${h[0].id}/undo`)).status).toBe(403)
  })

  test('proposal: whoever cannot does not apply; whoever can applies everything at once, only once', async () => {
    const p = banco.createProposal({
      workspaceId: ws,
      agenteId: seiva.id,
      execucaoId: null,
      conversaId: null,
      titulo: 'Vendas',
      porque: 'falta quem cuide',
      itens: [
        { tipo: 'criar_agente', dados: { nome: 'Max', funcao: 'Vendas' } },
        { tipo: 'alterar_agente', agenteId: teo.id, dados: { pausado: true } },
      ],
    })
    expect((await caio('POST', `/api/w/${ws}/proposals/${p.id}/apply`)).status).toBe(403)
    expect((await dona('GET', `/api/w/${ws}`)).dados.propostas.map((x: Json) => x.id)).toEqual([p.id])
    const r = await dona('POST', `/api/w/${ws}/proposals/${p.id}/apply`)
    expect(r.status).toBe(200)
    expect(r.dados.estado).toBe('applied')
    const agentes = (await dona('GET', `/api/w/${ws}/agents`)).dados
    expect(agentes.some((a: Json) => a.nome === 'Max')).toBe(true)
    expect(agentes.find((a: Json) => a.id === teo.id).pausado).toBe(true)
    const h = (await dona('GET', `/api/w/${ws}/changes`)).dados
    expect(h.filter((m: Json) => m.propostaId === p.id)).toHaveLength(2)
    expect((await dona('POST', `/api/w/${ws}/proposals/${p.id}/apply`)).status).toBe(409)
  })

  test('proposal with one item that cannot be done applies none', async () => {
    const p = banco.createProposal({
      workspaceId: ws,
      agenteId: seiva.id,
      execucaoId: null,
      conversaId: null,
      titulo: 'Dois Max',
      porque: '',
      itens: [
        { tipo: 'alterar_agente', agenteId: teo.id, dados: { funcao: 'QA only' } },
        { tipo: 'criar_agente', dados: { nome: 'Max' } },
      ],
    })
    expect((await dona('POST', `/api/w/${ws}/proposals/${p.id}/apply`)).status).toBe(403)
    expect((await dona('GET', `/api/w/${ws}/agents`)).dados.find((a: Json) => a.id === teo.id).funcao).toBe(
      'Dev',
    )
    expect((await dona('POST', `/api/w/${ws}/proposals/${p.id}/reject`)).dados.estado).toBe('declined')
  })

  test('team proposal: role, department and app; undo asks for what doing asked for', async () => {
    const caioId = (await dona('GET', `/api/w/${ws}`)).dados.membros.find((m: Json) => m.nome === 'Caio').id
    const cx = banco.createConnection({
      workspaceId: ws,
      app: 'mcp',
      nome: 'Velho',
      slug: 'velho',
      transporte: 'http',
      url: 'http://127.0.0.1:1',
      args: [],
      autenticacao: 'none',
    })
    const p = banco.createProposal({
      workspaceId: ws,
      agenteId: seiva.id,
      execucaoId: null,
      conversaId: null,
      titulo: 'Organizar o time',
      porque: 'falta um cargo e sobra um app',
      itens: [
        { tipo: 'criar_cargo', dados: { nome: 'Financeiro', permissoes: ['custos.ver'] } },
        { tipo: 'criar_setor', dados: { nome: 'Produto' } },
        { tipo: 'alterar_pessoa', pessoaId: caioId, alvo: 'Caio', dados: { escopo: 'proprio' } },
        { tipo: 'apagar_conexao', conexaoId: cx.id, alvo: 'Velho' },
      ],
    })
    // quem não conecta apps nem organiza o time não aplica
    expect((await caio('POST', `/api/w/${ws}/proposals/${p.id}/apply`)).status).toBe(403)
    const r = await dona('POST', `/api/w/${ws}/proposals/${p.id}/apply`)
    expect(r.status).toBe(200)
    const painel = (await dona('GET', `/api/w/${ws}`)).dados
    expect(painel.cargosTime.map((c: Json) => c.nome)).toContain('Financeiro')
    expect(painel.setores.map((s: Json) => s.nome)).toContain('Produto')
    expect(painel.membros.find((m: Json) => m.id === caioId).escopo).toBe('proprio')
    expect(banco.connection(cx.id)).toBeNull()
    const h = (await dona('GET', `/api/w/${ws}/changes`)).dados.filter((m: Json) => m.propostaId === p.id)
    expect(h.map((m: Json) => `${m.acao}:${m.alvoTipo}`).sort()).toEqual([
      'alterar:pessoa',
      'apagar:conexao',
      'criar:cargo',
      'criar:setor',
    ])
    const cargo = h.find((m: Json) => m.alvoTipo === 'cargo')
    const app2 = h.find((m: Json) => m.alvoTipo === 'conexao')
    // membro não desfaz o cargo; o app apagado não volta
    expect((await caio('POST', `/api/w/${ws}/changes/${cargo.id}/undo`)).status).toBe(403)
    expect((await dona('POST', `/api/w/${ws}/changes/${app2.id}/undo`)).status).toBe(409)
    expect((await dona('POST', `/api/w/${ws}/changes/${cargo.id}/undo`)).status).toBe(200)
    expect((await dona('GET', `/api/w/${ws}`)).dados.cargosTime.map((c: Json) => c.nome)).not.toContain(
      'Financeiro',
    )
  })
})
