/** ADR 0078: enquetes do agente. Sem rede. */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { FERRAMENTAS } from '@broto/motor'
import { contaEnquete, type Parte } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { criaCifra } from './cifra'

setDefaultTimeout(30_000)

const dir = pastaTemporaria('broto-enquete-')
const banco = new Banco()
let app: ReturnType<typeof criaApp>
let cookie = ''
let ws = ''
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })

const vota = (id: string, opcoes: number[]) =>
  app.app.request(`http://localhost/api/w/${ws}/mensagens/${id}/voto`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ opcoes }),
  })
const enquete = (multipla = false, fechaEm = Date.now() + 3600_000): Parte => ({
  tipo: 'enquete',
  pergunta: 'Que dia?',
  opcoes: ['Terça', 'Quinta', 'Sexta'],
  multipla,
  votos: {},
  fechaEm,
  fechada: false,
})

beforeAll(async () => {
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('s'.repeat(32)) })
  const r = await app.app.request('http://localhost/api/conta/cadastro', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Ana', email: 'ana@enquete.test', senha: 'senha-bem-longa-1' }),
  })
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

test('a ferramenta põe a enquete na resposta: 2 a 8 opções, prazo até 7 dias, só em conversa', async () => {
  const f = FERRAMENTAS.find((x) => x.nome === 'abrir_enquete')
  if (!f) throw new Error('sem a ferramenta')
  const partes: Parte[] = []
  // biome-ignore lint/suspicious/noExplicitAny: contexto mínimo, só o que a ferramenta usa
  const ctx = { partes, execucao: { conversaId: 'c1', rotinaId: null } } as any
  await f.executa(ctx, { pergunta: 'Que dia?', opcoes: ['Terça', 'Quinta'], horas: 9999 })
  const e = partes[0]
  expect(e?.tipo === 'enquete' && Math.round((e.fechaEm - Date.now()) / 3600_000)).toBe(168)
  await expect(f.executa(ctx, { pergunta: 'De novo', opcoes: ['a', 'b'] })).rejects.toThrow('already')
  // biome-ignore lint/suspicious/noExplicitAny: idem
  const rotina = { partes: [], execucao: { conversaId: 'c1', rotinaId: 'r1' } } as any
  expect(await f.executa(rotina, { pergunta: 'x', opcoes: ['a', 'b'] })).toContain('only in a conversation')
})

test('votar, trocar e tirar o voto; com todos votando, fecha e o resultado vai ao agente', async () => {
  const [seiva] = banco.agentes(ws)
  const ana = banco.pessoaPorEmail('ana@enquete.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const conv = banco.criaConversaRapida(ws, ana.id, seiva)
  const m = banco.criaMensagem({
    conversaId: conv.id,
    autorTipo: 'agente',
    autorId: seiva.id,
    texto: 'Vamos marcar?',
    partes: [enquete()],
  })

  expect((await vota(m.id, [0, 1])).status).toBe(400)
  // na conversa direta, Ana é a única pessoa: o voto dela fecha
  const r = await vota(m.id, [1])
  expect(r.status).toBe(200)
  const e = banco.mensagem(m.id)?.partes[0]
  expect(e?.tipo === 'enquete' && e.fechada).toBe(true)
  expect(e?.tipo === 'enquete' && e.votos).toEqual({ [ana.id]: [1] })
  expect((await vota(m.id, [0])).status).toBe(409)
  const ev = banco.eventosEntrada(ws, { agenteId: seiva.id }).find((x) => x.chave === `enquete:${m.id}`)
  expect(ev?.texto).toContain('A enquete "Que dia?" fechou com 1 voto')
  expect(ev?.texto).toContain('- Quinta: 1 (Ana)')
})

test('enquete vencida fecha na subida do servidor', async () => {
  const [seiva] = banco.agentes(ws)
  const ana = banco.pessoaPorEmail('ana@enquete.test')
  if (!seiva || !ana) throw new Error('sem dados')
  const conv = banco.criaConversaRapida(ws, ana.id, seiva)
  const m = banco.criaMensagem({
    conversaId: conv.id,
    autorTipo: 'agente',
    autorId: seiva.id,
    texto: 'Votem',
    partes: [enquete(true, Date.now() - 1000)],
  })
  const outro = criaApp({ config: cfg, db: banco, cifra: await criaCifra('s'.repeat(32)) })
  const e = banco.mensagem(m.id)?.partes[0]
  expect(e?.tipo === 'enquete' && e.fechada).toBe(true)
  outro.encerra()
})

test('contaEnquete', () => {
  expect(contaEnquete({ opcoes: ['a', 'b', 'c'], votos: { p1: [0, 2], p2: [2], p3: [9] } })).toEqual({
    porOpcao: [['p1'], [], ['p1', 'p2']],
    votantes: 3,
  })
})
