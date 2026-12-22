import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = pastaTemporaria('broto-hab-exec-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', PUBLIC_URL: 'http://broto.test' })
let app: ReturnType<typeof criaApp>
const banco = new Banco()

beforeAll(async () => {
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('z'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

test('salvar execução como habilidade: entra como proposta, sem argumentos nem segredo (#996)', async () => {
  let cookie = ''
  const pede = async (metodo: string, caminho: string, corpo?: unknown) => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    return { status: r.status, dados: (await r.json().catch(() => null)) as Json }
  }
  const ws: string = (
    await pede('POST', '/api/account/signup', { nome: 'Ana', email: 'ana@acme.com', senha: '12345678' })
  ).dados.workspaces[0].id
  const agente = banco.criaAgente(ws, {
    nome: 'Max',
    funcao: 'Apoio',
    cor: 'verde',
    instrucoes: '',
    provedor: 'ollama',
    modelo: 'x',
  })
  const ex = banco.criaExecucao({ workspaceId: ws, agenteId: agente.id, pedido: 'resumir', titulo: 'Resumo' })
  const rota = `/api/w/${ws}/runs/${ex.id}/skill`

  // execução que não terminou bem não vira habilidade
  banco.atualizaExecucao(ex.id, { estado: 'falhou', erro: 'x' })
  expect((await pede('POST', rota, { nome: 'resumo' })).status).toBe(400)

  banco.atualizaExecucao(ex.id, {
    estado: 'pronta',
    historico: [
      { papel: 'usuario', texto: 'resumir' },
      {
        papel: 'assistente',
        texto: '',
        chamadas: [
          { id: 'c1', nome: 'ler_nota', argumentos: { slug: 'senha-sk-ant-api03-SEGREDO123456789' } },
        ],
      },
      { papel: 'ferramenta', resultados: [{ chamadaId: 'c1', nome: 'ler_nota', conteudo: 'ok' }] },
    ],
  })
  const r = await pede('POST', rota, { nome: 'resumo' })
  expect(r.status).toBe(201)
  expect(r.dados.habilidade.estado).toBe('proposta')
  expect(r.dados.habilidade.instrucao).toContain('ler_nota')
  expect(JSON.stringify(r.dados)).not.toContain('SEGREDO123456789')
  // proposta não vale para agente nenhum até ativar
  expect(banco.habilidadePorNome(ws, 'resumo')).toBeNull()
  expect((await pede('POST', rota, { nome: 'resumo' })).status).toBe(409)
  expect((await pede('POST', `/api/w/${ws}/skills/${r.dados.habilidade.id}/activate`)).status).toBe(200)
})
