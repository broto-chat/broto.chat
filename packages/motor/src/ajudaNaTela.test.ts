/**
 * ADR 0059: o agente sem máquina própria usa a do time, e pede a mão da pessoa na tela quando só
 * ela pode fazer algo. Sem rede: o provedor segue um roteiro e a máquina é falsa.
 */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Banco } from '@broto/db'
import type { Agente, Id, Ordem } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { dicaDePaginaVazia } from './ferramentas/web'
import type { Chamada, Pedido, Provedor, Resposta } from './historico'
import { Motor } from './motor'
import type { MaquinasDoMotor } from './motor/base'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

function prepara(chamadas: Chamada[], comMaquinaDoTime = true) {
  const dataDir = pastaTemporaria('broto-ajuda-tela-')
  pastas.push(dataDir)
  const db = new Banco()
  const p = db.criaPessoa('ana@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const maquina = db.criaMaquina({ workspaceId: w.id, nome: 'Este servidor', tipo: 'server' }, 'h')
  const vistos: Pedido[] = []
  let i = 0
  const provedor: Provedor = {
    async responde(pedido: Pedido): Promise<Resposta> {
      vistos.push(pedido)
      const c = chamadas[i++]
      return { texto: c ? '' : 'pronto', chamadas: c ? [c] : [], uso: { entrada: 1, saida: 1 } }
    },
  }
  let assumida: Id | null = null
  const ordens: Ordem[] = []
  const central: MaquinasDoMotor = {
    ligada: () => true,
    assumidaPor: () => assumida,
    async pede<T>(_m: Id, o: Ordem) {
      ordens.push(o)
      return { png: 'iVBORw0KGgo=', largura: 1280, altura: 800 } as T
    },
  }
  const motor = new Motor({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: (_a: Agente) => provedor,
    maquinas: central,
    ...(comMaquinaDoTime ? { maquinaPadrao: () => maquina.id } : {}),
  })
  const teo = db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { conversas: 'escrever', computador: 'escrever' },
    responsavelId: p.id,
  })
  const conversa = motor.direta(w.id, p.id, teo)
  const pede = (texto: string) => {
    db.criaMensagem({ conversaId: conversa.id, autorTipo: 'pessoa', autorId: p.id, texto })
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: teo.id,
      conversaId: conversa.id,
      pedido: texto,
      pessoaId: p.id,
    })
    motor.enfileira(e)
    return e
  }
  return { db, p, w, motor, teo, pede, vistos, ordens, assume: (q: Id | null) => (assumida = q) }
}

const nomes = (p?: Pedido) => (p?.ferramentas ?? []).map((f) => f.nome)

describe('team machine', () => {
  test("without its own machine, the agent uses the team's: it has a browser, screen and the help request", async () => {
    const { motor, pede, vistos } = prepara([])
    pede('abra o site')
    await motor.ocioso()
    expect(nomes(vistos[0])).toEqual(
      expect.arrayContaining(['navegador_abrir', 'tela_ver', 'pedir_ajuda_na_tela']),
    )
    expect(vistos[0]?.sistema).toContain('pedir_ajuda_na_tela')
  })

  test('without a team machine, no screen', async () => {
    const { motor, pede, vistos } = prepara([], false)
    pede('abra o site')
    await motor.ocioso()
    expect(nomes(vistos[0])).not.toContain('navegador_abrir')
    expect(nomes(vistos[0])).not.toContain('pedir_ajuda_na_tela')
  })

  test('a machine from another workspace does not count', async () => {
    const { db, motor, pede, vistos } = prepara([], false)
    const outro = db.criaWorkspace('Outro', db.criaPessoa('rui@b.c', 'Rui', 'x').id)
    const alheia = db.criaMaquina({ workspaceId: outro.id, nome: 'Dele', tipo: 'server' }, 'h2')
    ;(motor as unknown as { o: { maquinaPadrao: () => string } }).o.maquinaPadrao = () => alheia.id
    pede('abra o site')
    await motor.ocioso()
    expect(nomes(vistos[0])).not.toContain('navegador_abrir')
  })
})

describe('pedir_ajuda_na_tela', () => {
  test('waits for the person, and carries on with their note and the screen again', async () => {
    const { db, motor, p, w, pede, vistos, ordens } = prepara([
      { id: 'c1', nome: 'pedir_ajuda_na_tela', argumentos: { o_que: 'Entrar na conta Google da empresa' } },
    ])
    const e = pede('veja as experiências do site')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('waiting')
    const [ap] = db.aprovacoes(w.id, 'pending')
    expect(ap?.ferramenta).toBe('pedir_ajuda_na_tela')
    expect(ap?.titulo).toBe('I need you on the screen: Entrar na conta Google da empresa')
    db.respondeAprovacao(ap?.id ?? '', 'Entrei com a conta suporte@')
    motor.decide(ap?.id ?? '', 'approved', p.id)
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('ready')
    const depois = JSON.stringify(vistos.at(-1)?.turnos)
    expect(depois).toContain('Ana did what you asked on the screen')
    expect(depois).toContain('Entrei com a conta suporte@')
    // olhou a tela de novo
    expect(ordens.some((o) => o.tipo === 'tela')).toBe(true)
  })

  test('"I can\'t right now": the agent finds out and does not look at the screen', async () => {
    const { db, motor, p, w, pede, ordens } = prepara([
      { id: 'c1', nome: 'pedir_ajuda_na_tela', argumentos: { o_que: 'Resolver o captcha' } },
    ])
    const e = pede('entre no painel')
    await motor.ocioso()
    const [ap] = db.aprovacoes(w.id, 'pending')
    motor.decide(ap?.id ?? '', 'declined', p.id)
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('ready')
    expect(ordens.filter((o) => o.tipo === 'tela')).toHaveLength(0)
  })
})

describe('page that renders in the browser', () => {
  test('almost empty: with a machine, tells to open in the browser; without, says what is missing', () => {
    expect(dicaDePaginaVazia('MASP Exposições', true)).toContain('navegador_abrir')
    expect(dicaDePaginaVazia('MASP Exposições', false)).toContain('computer with a browser')
    expect(dicaDePaginaVazia('x'.repeat(500), true)).toBe('')
  })
})

describe('decision after the agent stopped', () => {
  test('approved when the work had already finished: the agent wakes in the same conversation to carry on', async () => {
    const { db, motor, p, w, pede, vistos } = prepara([
      { id: 'c1', nome: 'pedir_ajuda_na_tela', argumentos: { o_que: 'Digitar a senha do homolog' } },
    ])
    const e = pede('teste o login do homolog')
    await motor.ocioso()
    const [ap] = db.aprovacoes(w.id, 'pending')
    db.atualizaExecucao(e.id, { estado: 'stopped' })
    motor.decide(ap?.id ?? '', 'approved', p.id)
    await motor.ocioso()
    const nova = db.execucoes(w.id).find((x) => x.id !== e.id)
    expect(nova?.conversaId).toBe(e.conversaId)
    const primeiro = vistos.at(-1)?.turnos?.[0]
    const pedido = primeiro && 'texto' in primeiro ? String(primeiro.texto) : ''
    expect(pedido).toContain(
      'Ana approved "I need you on the screen: Digitar a senha do homolog" after you stopped',
    )
    expect(pedido).not.toContain('Whoever woke you was a colleague')
  })

  test('decidida a tempo, nada de trabalho a mais', async () => {
    const { db, motor, p, w, pede } = prepara([
      { id: 'c1', nome: 'pedir_ajuda_na_tela', argumentos: { o_que: 'Entrar na conta' } },
    ])
    pede('entre na conta')
    await motor.ocioso()
    const [ap] = db.aprovacoes(w.id, 'pending')
    motor.decide(ap?.id ?? '', 'approved', p.id)
    await motor.ocioso()
    expect(db.execucoes(w.id)).toHaveLength(1)
  })
})
