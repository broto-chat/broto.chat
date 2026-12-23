import { afterAll, expect, test } from 'bun:test'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import {
  aparenciaAutomatica,
  CHAPEUS_BROTO,
  CORES_BROTO,
  EXPRESSOES_AUTOMATICAS,
  expressaoAutomatica,
} from '@broto/tipos'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const { app, encerra } = criaApp({
  config: config({
    DATA_DIR: '/tmp/broto-aparencia',
    OLLAMA_URL: 'http://127.0.0.1:1',
    CADASTRO_ABERTO: 'true',
  }),
  db: new Banco(),
  cifra: await criaCifra('q'.repeat(32)),
})
afterAll(() => encerra())

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any
let cookie = ''
const pede = async (metodo: string, caminho: string, corpo?: unknown) => {
  const r = await app.request(caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', cookie },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  return { status: r.status, dados: (await r.json().catch(() => ({}))) as Json }
}

test('aparenciaAutomatica: does not repeat hat + color and repeats only when pairs run out', () => {
  const usados: { chapeu: string; cor: string }[] = []
  const pool = CHAPEUS_BROTO.filter((c) => c !== 'nenhum')
  const vistos = new Set<string>()
  for (let i = 0; i < pool.length * CORES_BROTO.length; i++) {
    const a = aparenciaAutomatica(usados)
    const chave = `${a.chapeu}|${a.cor}`
    expect(vistos.has(chave)).toBe(false)
    vistos.add(chave)
    usados.push(a)
  }
  expect(aparenciaAutomatica(usados).chapeu).toBe(pool[0] as never)
})

test('new agent gets a hat and color nobody uses; what the person picks wins', async () => {
  const ws = (
    await pede('POST', '/api/account/signup', { nome: 'Rita', email: 'r@x.com', senha: 'senha-bem-longa-1' })
  ).dados.workspaces[0].id
  const a1 = (await pede('POST', `/api/w/${ws}/agents`, { nome: 'Ana' })).dados.agente
  const a2 = (await pede('POST', `/api/w/${ws}/agents`, { nome: 'Beto' })).dados.agente
  expect(a1.chapeu).not.toBe('nenhum')
  expect(`${a1.chapeu}|${a1.cor}`).not.toBe(`${a2.chapeu}|${a2.cor}`)

  const livre = (await pede('POST', `/api/w/${ws}/agents`, { nome: 'Caco', chapeu: 'nenhum', cor: 'rose' }))
    .dados.agente
  expect(livre.chapeu).toBe('nenhum')
  expect(livre.cor).toBe('rose')

  const mudou = await pede('PATCH', `/api/w/${ws}/agents/${a1.id}`, {
    chapeu: 'bruxa',
    expressao: 'heureux',
  })
  expect(mudou.status).toBe(200)
  expect(mudou.dados.chapeu).toBe('bruxa')
  expect(mudou.dados.expressao).toBe('heureux')
  // não mexe nos outros agentes
  const outro = (await pede('GET', `/api/w/${ws}/agents/${a2.id}`)).dados.agente
  expect(outro.chapeu).toBe(a2.chapeu)

  expect((await pede('PATCH', `/api/w/${ws}/agents/${a1.id}`, { cor: '#aabbcc' })).status).toBe(400)
  expect((await pede('PATCH', `/api/w/${ws}/agents/${a1.id}`, { chapeu: '../x' })).status).toBe(400)
  // chapéus que o app não oferece (saíram do mascote do app) dão 400, um a um
  for (const fora of ['bone', 'gorro', 'cartola', 'palha', 'festa']) {
    expect((await pede('PATCH', `/api/w/${ws}/agents/${a1.id}`, { chapeu: fora })).status).toBe(400)
  }
})

test('automatic face: the least used in the workspace, never a face outside the list', () => {
  expect(expressaoAutomatica([], () => 0)).toBe(EXPRESSOES_AUTOMATICAS[0])
  const usadas = EXPRESSOES_AUTOMATICAS.filter((e) => e !== 'curieux')
  expect(expressaoAutomatica(usadas, () => 0.99)).toBe('curieux')
  for (let i = 0; i < 50; i++)
    expect(EXPRESSOES_AUTOMATICAS as readonly string[]).toContain(expressaoAutomatica(['triste', 'colere']))
})

test('agent created without a face gets an automatic one; two in a row do not repeat', async () => {
  const ws = (
    await pede('POST', '/api/account/signup', { nome: 'Lu', email: 'lu@x.com', senha: 'senha-bem-longa-1' })
  ).dados.workspaces[0].id
  const a = (await pede('POST', `/api/w/${ws}/agents`, { nome: 'Edu' })).dados.agente
  const b = (await pede('POST', `/api/w/${ws}/agents`, { nome: 'Fia' })).dados.agente
  expect(EXPRESSOES_AUTOMATICAS as readonly string[]).toContain(a.expressao)
  expect(a.expressao).not.toBe(b.expressao)
})
