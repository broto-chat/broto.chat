/** ADR 0064: cartão de opções no fim da resposta. Um toque responde, uma vez só. Sem rede. */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { FERRAMENTAS } from '@broto/motor'
import type { Parte } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { criaCifra } from './cifra'

setDefaultTimeout(30_000)

const dir = pastaTemporaria('broto-escolhas-')
const banco = new Banco()
let app: ReturnType<typeof criaApp>
let cookie = ''
let ws = ''

const pede = async (metodo: string, caminho: string, corpo?: unknown) => {
  const r = await app.app.request(`http://localhost${caminho}`, {
    method: metodo,
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  // biome-ignore lint/suspicious/noExplicitAny: resposta de teste, conferida com expect
  const dados: any = await r.json().catch(() => null)
  return { status: r.status, dados }
}

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('s'.repeat(32)) })
  const r = await pede('POST', '/api/conta/cadastro', {
    nome: 'Ana',
    email: 'ana@escolhas.test',
    senha: 'senha-bem-longa-1',
  })
  ws = r.dados.workspaces[0].id
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

test('a ferramenta põe o cartão na resposta: 2 a 6 opções, sem repetir, um por resposta', async () => {
  const f = FERRAMENTAS.find((x) => x.nome === 'oferecer_escolhas')
  if (!f) throw new Error('sem a ferramenta')
  const partes: Parte[] = []
  // biome-ignore lint/suspicious/noExplicitAny: contexto mínimo, só o que a ferramenta usa
  const ctx = { partes } as any
  const ok = await f.executa(ctx, { pergunta: 'Qual ambiente?', opcoes: [' Produção ', 'Homologação'] })
  expect(ok).toContain('card')
  expect(partes).toEqual([
    { tipo: 'escolhas', pergunta: 'Qual ambiente?', opcoes: ['Produção', 'Homologação'] },
  ])
  await expect(f.executa(ctx, { pergunta: 'De novo?', opcoes: ['a', 'b'] })).rejects.toThrow('already')
  const vazio = { partes: [] } as unknown as typeof ctx
  await expect(f.executa(vazio, { pergunta: 'x', opcoes: ['só uma'] })).rejects.toThrow('2 to 6')
  await expect(f.executa(vazio, { pergunta: 'x', opcoes: ['A', 'a'] })).rejects.toThrow('repeated')
})

test('um toque responde: a escolha vira mensagem da pessoa e o cartão fecha para todos', async () => {
  const [seiva] = banco.agentes(ws)
  if (!seiva) throw new Error('sem agente')
  const ana = banco.pessoaPorEmail('ana@escolhas.test')
  if (!ana) throw new Error('sem pessoa')
  const conv = banco.criaConversaRapida(ws, ana.id, seiva)
  const m = banco.criaMensagem({
    conversaId: conv.id,
    autorTipo: 'agente',
    autorId: seiva.id,
    texto: 'Posso seguir de dois jeitos.',
    partes: [{ tipo: 'escolhas', pergunta: 'Qual ambiente?', opcoes: ['Produção', 'Homologação'] }],
  })

  expect((await pede('POST', `/api/w/${ws}/mensagens/${m.id}/escolha`, { opcao: 5 })).status).toBe(400)
  const r = await pede('POST', `/api/w/${ws}/mensagens/${m.id}/escolha`, { opcao: 1 })
  expect(r.status).toBe(200)
  expect(r.dados.resposta.texto).toBe('> Qual ambiente?\nHomologação')
  expect(r.dados.resposta.autorTipo).toBe('pessoa')
  const cartao = banco.mensagem(m.id)?.partes[0]
  expect(cartao?.tipo === 'escolhas' && cartao.resposta?.opcao).toBe(1)
  expect(cartao?.tipo === 'escolhas' && cartao.resposta?.pessoaId).toBe(ana.id)

  const de_novo = await pede('POST', `/api/w/${ws}/mensagens/${m.id}/escolha`, { opcao: 0 })
  expect(de_novo.status).toBe(409)
  const dela = banco.mensagens(conv.id).filter((x) => x.autorTipo === 'pessoa')
  expect(dela).toHaveLength(1)

  const sem = banco.criaMensagem({ conversaId: conv.id, autorTipo: 'agente', autorId: seiva.id, texto: 'oi' })
  expect((await pede('POST', `/api/w/${ws}/mensagens/${sem.id}/escolha`, { opcao: 0 })).status).toBe(404)
})
