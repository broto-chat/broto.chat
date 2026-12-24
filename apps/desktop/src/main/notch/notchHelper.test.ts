import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { readNotchOutput } from '@broto/types'
import {
  CLOSE_ALONE_MS,
  FLOATING_MEASURES,
  INPUT_WAIT_MS,
  NOTICE_DURATION_MS,
  NotchHelper,
  OUTPUT_WAIT_MS,
  readPageRequest,
} from './notchHelper'

// a hand-made clock: the test moves time
class Clock {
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
    const end = this.t + ms
    for (;;) {
      this.fila.sort((a, b) => a.em - b.em)
      const p = this.fila[0]
      if (!p || p.em > end) break
      this.fila.shift()
      this.t = p.em
      p.fn()
    }
    this.t = end
  }
}

function build() {
  const rel = new Clock()
  const outputs: string[] = []
  const scenes: Record<string, unknown>[] = []
  const screens: (number[] | null)[] = []
  const a: NotchHelper = new NotchHelper({
    saida: (l) => outputs.push(l),
    muda: () => scenes.push(a.scene()),
    telas: (ids) => screens.push(ids),
    espera: rel.espera,
  })
  // the mouse rests on the island until it opens
  const enter = (who = 'principal') => {
    a.age({ tipo: 'mouse', dentro: true }, who)
    rel.anda(INPUT_WAIT_MS)
  }
  const lastOne = () => scenes.at(-1) as Record<string, unknown>
  const read = () => outputs.map((l) => readNotchOutput(l.trim())).map((r) => (r.ok ? r.mensagem : r))
  return {
    a,
    rel,
    saidas: outputs,
    cenas: scenes,
    telas: screens,
    entra: enter,
    ultima: lastOne,
    lidas: read,
  }
}

const REQUESTS =
  '{"v":1,"tipo":"pedidos","lista":[{"id":"ms_1","versao":"sem-versao","agente":"Rafael","texto":"Which model?","risco":"baixo","tipo":"pergunta","opcoes":["A","B"]},{"id":"ok_1","versao":"v1","agente":"Lia","texto":"Send it?","risco":"baixo"},{"id":"ok_2","versao":"v2","agente":"Max","texto":"Delete","risco":"alto"},{"id":"pr_1","versao":"sem-versao","agente":"Duda","texto":"Screens","risco":"baixo","tipo":"abrir"}]}'
const ARM = '{"v":1,"tipo":"braco","nome":"Seiva","cor":"ouro","trabalhando":3}'

describe('the notch helper on Windows', () => {
  test('starts by stating the version and draws the closed island at the top', () => {
    const t = build()
    t.a.start()
    expect(t.lidas()).toEqual([{ v: 1, tipo: 'pronto', versoes: [1] }])
    expect(t.ultima().vista).toBe('recolhido')
    expect(t.a.area()).toEqual({ x: 375, y: FLOATING_MEASURES.topo, w: 150, h: 32 })
  })

  test('accepts the valid protocol examples and rejects the invalid ones with the same reason', () => {
    const ex = JSON.parse(
      readFileSync(join(import.meta.dir, '..', '..', '..', 'notch', 'protocolo', 'v1.json'), 'utf8'),
    ) as { entrada: { validas: string[]; invalidas: { linha: string; motivo: string }[] } }
    for (const l of ex.entrada.validas) {
      const t = build()
      t.a.receive(l)
      expect(t.saidas).toEqual([])
    }
    for (const inv of ex.entrada.invalidas) {
      const t = build()
      t.a.receive(inv.linha)
      const r = t.lidas()[0] as { tipo: string; motivo: string }
      expect(r.tipo).toBe('erro')
      expect(r.motivo).toBe(inv.motivo)
    }
  })

  test('the notice lasts 3 s; the mouse opens and beats the notice; leaving collapses a bit later', () => {
    const t = build()
    t.a.receive('{"v":1,"tipo":"reacao","agente":"Seiva","reacao":"entrega","texto":"Done"}')
    expect(t.ultima().vista).toBe('aviso')
    expect(t.a.area().h).toBe(58)
    t.rel.anda(NOTICE_DURATION_MS)
    expect(t.ultima().vista).toBe('recolhido')
    t.entra()
    expect(t.ultima().vista).toBe('aberto')
    expect(t.a.area()).toEqual({ x: 120, y: 10, w: 660, h: 290 })
    t.a.receive(JSON.stringify({ v: 1, tipo: 'prefs', olhosSeguem: true, reacoes: 'todas', escala: 1.15 }))
    expect(t.a.area()).toEqual({ x: 71, y: 10, w: 759, h: 290 })
    t.a.age({ tipo: 'mouse', dentro: false })
    t.rel.anda(OUTPUT_WAIT_MS - 1)
    expect(t.ultima().vista).toBe('aberto')
    t.rel.anda(1)
    expect(t.ultima().vista).toBe('recolhido')
  })

  test('the language comes with the prefs and is english when missing', () => {
    const t = build()
    expect(t.a.scene().idioma).toBe('en')
    t.a.receive(JSON.stringify({ v: 1, tipo: 'prefs', olhosSeguem: true, reacoes: 'todas', idioma: 'pt-BR' }))
    expect(t.a.scene().idioma).toBe('pt-BR')
    t.a.receive(
      JSON.stringify({ v: 1, tipo: 'prefs', olhosSeguem: true, reacoes: 'todas', idioma: 'klingon' }),
    )
    expect(t.a.scene().idioma).toBe('pt-BR')
    t.a.receive(JSON.stringify({ v: 1, tipo: 'prefs', olhosSeguem: true, reacoes: 'todas' }))
    expect(t.a.scene().idioma).toBe('en')
  })

  test('passing the mouse over does not open; stopping on it opens; clicking opens at once', () => {
    const t = build()
    t.a.age({ tipo: 'mouse', dentro: true })
    t.rel.anda(INPUT_WAIT_MS - 1)
    t.a.age({ tipo: 'mouse', dentro: false })
    t.rel.anda(INPUT_WAIT_MS + OUTPUT_WAIT_MS)
    expect(t.cenas.some((c) => c.vista === 'aberto')).toBe(false)
    t.a.age({ tipo: 'abreNotch' })
    expect(t.ultima().vista).toBe('aberto')
  })

  test('with an empty field, leaving collapses; with text typed, only close collapses', () => {
    const t = build()
    t.a.receive(ARM)
    t.entra()
    t.a.age({ tipo: 'foco', sim: true })
    expect(t.a.keyboard('principal')).toBe(true)
    t.a.age({ tipo: 'mouse', dentro: false })
    t.rel.anda(OUTPUT_WAIT_MS)
    expect(t.ultima().vista).toBe('recolhido')
    t.entra()
    t.a.age({ tipo: 'foco', sim: true })
    t.a.age({ tipo: 'texto', tem: true })
    t.a.age({ tipo: 'mouse', dentro: false })
    t.rel.anda(CLOSE_ALONE_MS)
    expect(t.ultima().vista).toBe('aberto')
    t.a.age({ tipo: 'fechar' })
    expect(t.ultima().vista).toBe('recolhido')
    expect(t.a.keyboard('principal')).toBe(false)
  })

  test('waiting for the right-hand answer, leaving collapses', () => {
    const t = build()
    t.a.receive(ARM)
    t.entra()
    t.a.age({ tipo: 'foco', sim: true })
    t.a.age({ tipo: 'texto', tem: true })
    t.a.age({ tipo: 'falar', texto: 'hi' })
    t.a.age({ tipo: 'mouse', dentro: false })
    t.rel.anda(OUTPUT_WAIT_MS)
    expect(t.ultima().vista).toBe('recolhido')
  })

  test('several screens: only the one under the mouse opens, and the app picks the screens', () => {
    const t = build()
    t.entra('2')
    expect(t.a.scene('2').vista).toBe('aberto')
    expect(t.a.scene('1').vista).toBe('recolhido')
    expect(t.a.keyboard('1')).toBe(false)
    t.a.receive('{"v":1,"tipo":"telas","ids":[1]}')
    expect(t.telas).toEqual([[1]])
    expect(t.a.telas).toEqual([1])
    t.a.receive('{"v":1,"tipo":"telas","ids":null}')
    expect(t.a.telas).toBeNull()
  })

  test('approve, answer and open go out as on the Mac, one decision at a time', () => {
    const t = build()
    t.a.receive(REQUESTS)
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
    t.a.receive('{"v":1,"tipo":"decisao","id":"ok_1","resultado":"mudou"}')
    expect((t.ultima().resultado as { resultado: string }).resultado).toBe('mudou')
    t.a.age({ tipo: 'permitir', id: 'ok_1' })
    expect(t.lidas()).toHaveLength(5)
  })

  test('speak: only with a right-hand, one at a time; a refused one leaves the screen', () => {
    const t = build()
    t.a.age({ tipo: 'falar', texto: 'hi' })
    expect(t.saidas).toEqual([])
    t.a.receive(ARM)
    t.a.age({ tipo: 'falar', texto: '  Which is the most urgent? ' })
    t.a.age({ tipo: 'falar', texto: 'and now?' })
    expect(t.lidas()).toEqual([{ v: 1, tipo: 'falar', n: 1, texto: 'Which is the most urgent?' }])
    expect(t.ultima().aba).toBe('conversa')
    t.a.receive('{"v":1,"tipo":"fala","n":1,"estado":"respondeu","texto":"The price of #422."}')
    expect(t.ultima().conversa).toEqual([
      { eu: true, texto: 'Which is the most urgent?' },
      { eu: false, texto: 'The price of #422.' },
    ])
    t.a.age({ tipo: 'falar', texto: 'secret' })
    t.a.receive('{"v":1,"tipo":"fala","n":2,"estado":"recusada"}')
    expect((t.ultima().conversa as unknown[]).length).toBe(2)
    expect(t.ultima().falha).toBe('recusada')
  })

  test('forget removes the conversation, even with a right-hand of the same name', () => {
    const t = build()
    t.a.receive(ARM)
    t.a.age({ tipo: 'falar', texto: 'hi' })
    t.a.receive('{"v":1,"tipo":"fala","n":1,"estado":"respondeu","texto":"Hi!"}')
    t.a.receive(ARM)
    expect((t.ultima().conversa as unknown[]).length).toBe(2)
    t.a.receive('{"v":1,"tipo":"esquecer"}')
    expect(t.ultima().conversa).toEqual([])
  })

  test('both tabs have the same height and quitting forgets everything', () => {
    const t = build()
    t.a.receive(ARM)
    t.entra()
    t.a.age({ tipo: 'aba', aba: 'conversa' })
    expect(t.a.area().h).toBe(290)
    t.a.age({ tipo: 'falar', texto: 'hi' })
    t.a.receive('{"v":1,"tipo":"encerrar"}')
    expect(t.a.encerrado).toBe(true)
    expect(t.a.conversa).toEqual([])
  })

  test('from the page, only known shapes', () => {
    expect(readPageRequest({ tipo: 'permitir', id: 'ok_1' })).toEqual({ tipo: 'permitir', id: 'ok_1' })
    expect(readPageRequest({ tipo: 'permitir', id: '../x' })).toBeNull()
    expect(readPageRequest({ tipo: 'responder', id: 'ms_1', opcao: 6 })).toBeNull()
    expect(readPageRequest({ tipo: 'aba', aba: 'outra' })).toBeNull()
    expect(readPageRequest({ tipo: 'abrir' })).toEqual({ tipo: 'abrir', id: null })
    expect(readPageRequest({ tipo: 'apaga' })).toBeNull()
    expect(readPageRequest('permitir')).toBeNull()
    expect(readPageRequest({ tipo: 'texto', tem: true })).toEqual({ tipo: 'texto', tem: true })
    expect(readPageRequest({ tipo: 'texto', tem: 'sim' })).toBeNull()
    expect(readPageRequest({ tipo: 'abreNotch' })).toEqual({ tipo: 'abreNotch' })
  })
})

describe('meeting in the notch', () => {
  const recording = JSON.stringify({
    v: 1,
    tipo: 'reuniao',
    reuniao: {
      estado: 'gravando',
      titulo: 'Daily',
      decorrido: 75,
      nivel: 6,
      chamada: true,
      falas: [{ eu: false, texto: 'Thursday at ten.' }],
    },
  })
  const invite = JSON.stringify({
    v: 1,
    tipo: 'convite',
    convite: { id: 'evt_1', motivo: 'agenda', titulo: 'Daily', detalhe: 'starts at 10:00', link: true },
  })
  const lastOne = (s: string[]) => readNotchOutput(s.at(-1) ?? '')

  test('the invite stays in the notice until the person decides, and dismissing only applies to it', () => {
    const { a, rel, saidas } = build()
    a.receive(invite)
    expect(a.vista).toBe('aviso')
    expect(a.aba).toBe('reuniao')
    rel.anda(NOTICE_DURATION_MS * 3)
    expect(a.vista).toBe('aviso')
    const before = saidas.length
    a.age({ tipo: 'dispensar', id: 'outro' })
    expect(saidas.length).toBe(before)
    a.age({ tipo: 'dispensar', id: 'evt_1' })
    expect(lastOne(saidas)).toEqual({ ok: true, mensagem: { v: 1, tipo: 'dispensar', id: 'evt_1' } })
    expect(a.vista).toBe('recolhido')
  })

  test('recording the invite joins the call only with a link; with no invite, it is a new meeting', () => {
    const { a, saidas } = build()
    a.receive(invite)
    a.age({ tipo: 'gravar', id: 'evt_1', entrar: true })
    expect(lastOne(saidas)).toEqual({
      ok: true,
      mensagem: { v: 1, tipo: 'gravar', id: 'evt_1', entrar: true },
    })
    expect(a.convite).toBeNull()
    a.age({ tipo: 'gravar', id: null, entrar: true })
    expect(lastOne(saidas)).toEqual({ ok: true, mensagem: { v: 1, tipo: 'gravar', id: null, entrar: false } })
  })

  test('recording: the meeting goes to the scene, the invite leaves, finish and open apply', () => {
    const { a, saidas } = build()
    a.receive(invite)
    a.receive(recording)
    expect(a.convite).toBeNull()
    expect(a.vista).toBe('recolhido')
    const before = saidas.length
    a.age({ tipo: 'gravar', id: null, entrar: false })
    expect(saidas.length).toBe(before)
    a.age({ tipo: 'terminar' })
    expect(lastOne(saidas)).toEqual({ ok: true, mensagem: { v: 1, tipo: 'terminar' } })
    a.age({ tipo: 'abrirReuniao' })
    expect(lastOne(saidas)).toEqual({ ok: true, mensagem: { v: 1, tipo: 'abrirReuniao' } })
    a.receive(invite)
    expect(a.convite).toBeNull()
    const c = a.scene()
    expect(c.reuniao).toMatchObject({ titulo: 'Daily', decorrido: 75 })
    expect(c.aba).toBe('reuniao')
    a.receive(JSON.stringify({ v: 1, tipo: 'reuniao', reuniao: null }))
    expect(a.aba).toBe('pede')
  })

  test('the page only requests known shapes', () => {
    expect(readPageRequest({ tipo: 'gravar', id: 'evt_1', entrar: true })).toEqual({
      tipo: 'gravar',
      id: 'evt_1',
      entrar: true,
    })
    expect(readPageRequest({ tipo: 'gravar' })).toEqual({ tipo: 'gravar', id: null, entrar: false })
    expect(readPageRequest({ tipo: 'dispensar' })).toBeNull()
    expect(readPageRequest({ tipo: 'aba', aba: 'reuniao' })).toEqual({ tipo: 'aba', aba: 'reuniao' })
  })
})
