import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { leSaidaNotch } from '@broto/tipos'
import {
  AjudanteNotch,
  DURACAO_AVISO_MS,
  ESPERA_DA_ENTRADA_MS,
  ESPERA_DA_SAIDA_MS,
  FECHA_SOZINHO_MS,
  lePedidoDaPagina,
  MEDIDAS_FLUTUANTE,
} from './notchAjudante'

// um relógio à mão: o teste anda o tempo
class Relogio {
  t = 0
  private fila: { em: number; fn: () => void; id: number }[] = []
  private n = 0
  espera = (ms: number, fn: () => void) => {
    const id = ++this.n
    this.fila.push({ em: this.t + ms, fn, id })
    return () => {
      this.fila = this.fila.filter((x) => x.id !== id)
    }
  }
  anda(ms: number) {
    const fim = this.t + ms
    for (;;) {
      this.fila.sort((a, b) => a.em - b.em)
      const p = this.fila[0]
      if (!p || p.em > fim) break
      this.fila.shift()
      this.t = p.em
      p.fn()
    }
    this.t = fim
  }
}

function monta() {
  const rel = new Relogio()
  const saidas: string[] = []
  const cenas: Record<string, unknown>[] = []
  const telas: (number[] | null)[] = []
  const a: AjudanteNotch = new AjudanteNotch({
    saida: (l) => saidas.push(l),
    muda: () => cenas.push(a.cena()),
    telas: (ids) => telas.push(ids),
    espera: rel.espera,
  })
  // o mouse para sobre a ilha até ela abrir
  const entra = (quem = 'principal') => {
    a.age({ tipo: 'mouse', dentro: true }, quem)
    rel.anda(ESPERA_DA_ENTRADA_MS)
  }
  const ultima = () => cenas.at(-1) as Record<string, unknown>
  const lidas = () => saidas.map((l) => leSaidaNotch(l.trim())).map((r) => (r.ok ? r.mensagem : r))
  return { a, rel, saidas, cenas, telas, entra, ultima, lidas }
}

const PEDIDOS =
  '{"v":1,"tipo":"pedidos","lista":[{"id":"ms_1","versao":"sem-versao","agente":"Rafael","texto":"Qual modelo?","risco":"baixo","tipo":"pergunta","opcoes":["A","B"]},{"id":"ok_1","versao":"v1","agente":"Lia","texto":"Mandar?","risco":"baixo"},{"id":"ok_2","versao":"v2","agente":"Max","texto":"Apagar","risco":"alto"},{"id":"pr_1","versao":"sem-versao","agente":"Duda","texto":"Telas","risco":"baixo","tipo":"abrir"}]}'
const BRACO = '{"v":1,"tipo":"braco","nome":"Seiva","cor":"ouro","trabalhando":3}'

describe('o ajudante do notch no Windows', () => {
  test('começa dizendo a versão e desenha a ilha fechada no topo', () => {
    const t = monta()
    t.a.inicio()
    expect(t.lidas()).toEqual([{ v: 1, tipo: 'pronto', versoes: [1] }])
    expect(t.ultima().vista).toBe('recolhido')
    expect(t.a.area()).toEqual({ x: 375, y: MEDIDAS_FLUTUANTE.topo, w: 150, h: 32 })
  })

  test('aceita os exemplos válidos do protocolo e recusa os inválidos com o mesmo motivo', () => {
    const ex = JSON.parse(
      readFileSync(join(import.meta.dir, '..', '..', '..', 'notch', 'protocolo', 'v1.json'), 'utf8'),
    ) as { entrada: { validas: string[]; invalidas: { linha: string; motivo: string }[] } }
    for (const l of ex.entrada.validas) {
      const t = monta()
      t.a.recebe(l)
      expect(t.saidas).toEqual([])
    }
    for (const inv of ex.entrada.invalidas) {
      const t = monta()
      t.a.recebe(inv.linha)
      const r = t.lidas()[0] as { tipo: string; motivo: string }
      expect(r.tipo).toBe('erro')
      expect(r.motivo).toBe(inv.motivo)
    }
  })

  test('aviso dura 3 s; o mouse abre e vence o aviso; sair recolhe um pouco depois', () => {
    const t = monta()
    t.a.recebe('{"v":1,"tipo":"reacao","agente":"Seiva","reacao":"entrega","texto":"Pronto"}')
    expect(t.ultima().vista).toBe('aviso')
    expect(t.a.area().h).toBe(58)
    t.rel.anda(DURACAO_AVISO_MS)
    expect(t.ultima().vista).toBe('recolhido')
    t.entra()
    expect(t.ultima().vista).toBe('aberto')
    expect(t.a.area()).toEqual({ x: 120, y: 10, w: 660, h: 290 })
    t.a.recebe(JSON.stringify({ v: 1, tipo: 'prefs', olhosSeguem: true, reacoes: 'todas', escala: 1.15 }))
    expect(t.a.area()).toEqual({ x: 71, y: 10, w: 759, h: 290 })
    t.a.age({ tipo: 'mouse', dentro: false })
    t.rel.anda(ESPERA_DA_SAIDA_MS - 1)
    expect(t.ultima().vista).toBe('aberto')
    t.rel.anda(1)
    expect(t.ultima().vista).toBe('recolhido')
  })

  test('passar o mouse por cima não abre; parar em cima abre; clicar abre na hora', () => {
    const t = monta()
    t.a.age({ tipo: 'mouse', dentro: true })
    t.rel.anda(ESPERA_DA_ENTRADA_MS - 1)
    t.a.age({ tipo: 'mouse', dentro: false })
    t.rel.anda(ESPERA_DA_ENTRADA_MS + ESPERA_DA_SAIDA_MS)
    expect(t.cenas.some((c) => c.vista === 'aberto')).toBe(false)
    t.a.age({ tipo: 'abreNotch' })
    expect(t.ultima().vista).toBe('aberto')
  })

  test('com o campo vazio, sair recolhe; com texto escrito, só o fechar recolhe', () => {
    const t = monta()
    t.a.recebe(BRACO)
    t.entra()
    t.a.age({ tipo: 'foco', sim: true })
    expect(t.a.teclado('principal')).toBe(true)
    t.a.age({ tipo: 'mouse', dentro: false })
    t.rel.anda(ESPERA_DA_SAIDA_MS)
    expect(t.ultima().vista).toBe('recolhido')
    t.entra()
    t.a.age({ tipo: 'foco', sim: true })
    t.a.age({ tipo: 'texto', tem: true })
    t.a.age({ tipo: 'mouse', dentro: false })
    t.rel.anda(FECHA_SOZINHO_MS)
    expect(t.ultima().vista).toBe('aberto')
    t.a.age({ tipo: 'fechar' })
    expect(t.ultima().vista).toBe('recolhido')
    expect(t.a.teclado('principal')).toBe(false)
  })

  test('esperando a resposta do braço direito, sair recolhe', () => {
    const t = monta()
    t.a.recebe(BRACO)
    t.entra()
    t.a.age({ tipo: 'foco', sim: true })
    t.a.age({ tipo: 'texto', tem: true })
    t.a.age({ tipo: 'falar', texto: 'oi' })
    t.a.age({ tipo: 'mouse', dentro: false })
    t.rel.anda(ESPERA_DA_SAIDA_MS)
    expect(t.ultima().vista).toBe('recolhido')
  })

  test('várias telas: só a do mouse abre, e o app escolhe as telas', () => {
    const t = monta()
    t.entra('2')
    expect(t.a.cena('2').vista).toBe('aberto')
    expect(t.a.cena('1').vista).toBe('recolhido')
    expect(t.a.teclado('1')).toBe(false)
    t.a.recebe('{"v":1,"tipo":"telas","ids":[1]}')
    expect(t.telas).toEqual([[1]])
    expect(t.a.telas).toEqual([1])
    t.a.recebe('{"v":1,"tipo":"telas","ids":null}')
    expect(t.a.telas).toBeNull()
  })

  test('aprovar, responder e abrir saem como no Mac, uma decisão por vez', () => {
    const t = monta()
    t.a.recebe(PEDIDOS)
    t.a.age({ tipo: 'permitir', id: 'ok_1' })
    t.a.age({ tipo: 'permitir', id: 'ok_1' })
    t.a.age({ tipo: 'permitir', id: 'ok_2' })
    t.a.age({ tipo: 'recusar', id: 'pr_1' })
    t.a.age({ tipo: 'permitir', id: 'ms_1' })
    t.a.age({ tipo: 'responder', id: 'ms_1', opcao: 1 })
    t.a.age({ tipo: 'responder', id: 'ms_1', opcao: 0 })
    t.a.age({ tipo: 'abrir', id: 'nao_existe' })
    expect(t.lidas()).toEqual([
      { v: 1, tipo: 'permitir', id: 'ok_1', versao: 'v1' },
      { v: 1, tipo: 'abrir', id: 'ok_2' },
      { v: 1, tipo: 'abrir', id: 'pr_1' },
      { v: 1, tipo: 'responder', id: 'ms_1', opcao: 1 },
    ])
    t.a.recebe('{"v":1,"tipo":"decisao","id":"ok_1","resultado":"mudou"}')
    expect((t.ultima().resultado as { resultado: string }).resultado).toBe('mudou')
    t.a.age({ tipo: 'permitir', id: 'ok_1' })
    expect(t.lidas()).toHaveLength(5)
  })

  test('falar: só com braço direito, uma por vez; recusada sai da tela', () => {
    const t = monta()
    t.a.age({ tipo: 'falar', texto: 'oi' })
    expect(t.saidas).toEqual([])
    t.a.recebe(BRACO)
    t.a.age({ tipo: 'falar', texto: '  Qual a mais urgente? ' })
    t.a.age({ tipo: 'falar', texto: 'e agora?' })
    expect(t.lidas()).toEqual([{ v: 1, tipo: 'falar', n: 1, texto: 'Qual a mais urgente?' }])
    expect(t.ultima().aba).toBe('conversa')
    t.a.recebe('{"v":1,"tipo":"fala","n":1,"estado":"respondeu","texto":"O preço da #422."}')
    expect(t.ultima().conversa).toEqual([
      { eu: true, texto: 'Qual a mais urgente?' },
      { eu: false, texto: 'O preço da #422.' },
    ])
    t.a.age({ tipo: 'falar', texto: 'segredo' })
    t.a.recebe('{"v":1,"tipo":"fala","n":2,"estado":"recusada"}')
    expect((t.ultima().conversa as unknown[]).length).toBe(2)
    expect(t.ultima().falha).toBe('recusada')
  })

  test('esquecer tira a conversa, mesmo com o braço direito de mesmo nome', () => {
    const t = monta()
    t.a.recebe(BRACO)
    t.a.age({ tipo: 'falar', texto: 'oi' })
    t.a.recebe('{"v":1,"tipo":"fala","n":1,"estado":"respondeu","texto":"Oi!"}')
    t.a.recebe(BRACO)
    expect((t.ultima().conversa as unknown[]).length).toBe(2)
    t.a.recebe('{"v":1,"tipo":"esquecer"}')
    expect(t.ultima().conversa).toEqual([])
  })

  test('as duas abas têm a mesma altura e o encerrar esquece tudo', () => {
    const t = monta()
    t.a.recebe(BRACO)
    t.entra()
    t.a.age({ tipo: 'aba', aba: 'conversa' })
    expect(t.a.area().h).toBe(290)
    t.a.age({ tipo: 'falar', texto: 'oi' })
    t.a.recebe('{"v":1,"tipo":"encerrar"}')
    expect(t.a.encerrado).toBe(true)
    expect(t.a.conversa).toEqual([])
  })

  test('da página, só formas conhecidas', () => {
    expect(lePedidoDaPagina({ tipo: 'permitir', id: 'ok_1' })).toEqual({ tipo: 'permitir', id: 'ok_1' })
    expect(lePedidoDaPagina({ tipo: 'permitir', id: '../x' })).toBeNull()
    expect(lePedidoDaPagina({ tipo: 'responder', id: 'ms_1', opcao: 6 })).toBeNull()
    expect(lePedidoDaPagina({ tipo: 'aba', aba: 'outra' })).toBeNull()
    expect(lePedidoDaPagina({ tipo: 'abrir' })).toEqual({ tipo: 'abrir', id: null })
    expect(lePedidoDaPagina({ tipo: 'apaga' })).toBeNull()
    expect(lePedidoDaPagina('permitir')).toBeNull()
    expect(lePedidoDaPagina({ tipo: 'texto', tem: true })).toEqual({ tipo: 'texto', tem: true })
    expect(lePedidoDaPagina({ tipo: 'texto', tem: 'sim' })).toBeNull()
    expect(lePedidoDaPagina({ tipo: 'abreNotch' })).toEqual({ tipo: 'abreNotch' })
  })
})

describe('reunião no notch', () => {
  const gravando = JSON.stringify({
    v: 1,
    tipo: 'reuniao',
    reuniao: {
      estado: 'gravando',
      titulo: 'Daily',
      decorrido: 75,
      nivel: 6,
      chamada: true,
      falas: [{ eu: false, texto: 'Quinta às dez.' }],
    },
  })
  const convite = JSON.stringify({
    v: 1,
    tipo: 'convite',
    convite: { id: 'evt_1', motivo: 'agenda', titulo: 'Daily', detalhe: 'starts at 10:00', link: true },
  })
  const ultima = (s: string[]) => leSaidaNotch(s.at(-1) ?? '')

  test('o convite fica no aviso até a pessoa decidir, e dispensar só vale para ele', () => {
    const { a, rel, saidas } = monta()
    a.recebe(convite)
    expect(a.vista).toBe('aviso')
    expect(a.aba).toBe('reuniao')
    rel.anda(DURACAO_AVISO_MS * 3)
    expect(a.vista).toBe('aviso')
    const antes = saidas.length
    a.age({ tipo: 'dispensar', id: 'outro' })
    expect(saidas.length).toBe(antes)
    a.age({ tipo: 'dispensar', id: 'evt_1' })
    expect(ultima(saidas)).toEqual({ ok: true, mensagem: { v: 1, tipo: 'dispensar', id: 'evt_1' } })
    expect(a.vista).toBe('recolhido')
  })

  test('gravar o convite entra na chamada só com link; sem convite, é uma reunião nova', () => {
    const { a, saidas } = monta()
    a.recebe(convite)
    a.age({ tipo: 'gravar', id: 'evt_1', entrar: true })
    expect(ultima(saidas)).toEqual({
      ok: true,
      mensagem: { v: 1, tipo: 'gravar', id: 'evt_1', entrar: true },
    })
    expect(a.convite).toBeNull()
    a.age({ tipo: 'gravar', id: null, entrar: true })
    expect(ultima(saidas)).toEqual({ ok: true, mensagem: { v: 1, tipo: 'gravar', id: null, entrar: false } })
  })

  test('gravando: a reunião vai para a cena, o convite sai, terminar e abrir valem', () => {
    const { a, saidas } = monta()
    a.recebe(convite)
    a.recebe(gravando)
    expect(a.convite).toBeNull()
    expect(a.vista).toBe('recolhido')
    const antes = saidas.length
    a.age({ tipo: 'gravar', id: null, entrar: false })
    expect(saidas.length).toBe(antes)
    a.age({ tipo: 'terminar' })
    expect(ultima(saidas)).toEqual({ ok: true, mensagem: { v: 1, tipo: 'terminar' } })
    a.age({ tipo: 'abrirReuniao' })
    expect(ultima(saidas)).toEqual({ ok: true, mensagem: { v: 1, tipo: 'abrirReuniao' } })
    a.recebe(convite)
    expect(a.convite).toBeNull()
    const c = a.cena()
    expect(c.reuniao).toMatchObject({ titulo: 'Daily', decorrido: 75 })
    expect(c.aba).toBe('reuniao')
    a.recebe(JSON.stringify({ v: 1, tipo: 'reuniao', reuniao: null }))
    expect(a.aba).toBe('pede')
  })

  test('a página só pede formas conhecidas', () => {
    expect(lePedidoDaPagina({ tipo: 'gravar', id: 'evt_1', entrar: true })).toEqual({
      tipo: 'gravar',
      id: 'evt_1',
      entrar: true,
    })
    expect(lePedidoDaPagina({ tipo: 'gravar' })).toEqual({ tipo: 'gravar', id: null, entrar: false })
    expect(lePedidoDaPagina({ tipo: 'dispensar' })).toBeNull()
    expect(lePedidoDaPagina({ tipo: 'aba', aba: 'reuniao' })).toEqual({ tipo: 'aba', aba: 'reuniao' })
  })
})
