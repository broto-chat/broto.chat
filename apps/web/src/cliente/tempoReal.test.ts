import { describe, expect, test } from 'bun:test'
import type { Aviso } from '@broto/tipos'
import { esperaReabrir, type Fonte, type MotivoRecarga, TempoReal } from './tempoReal'

class FonteFalsa implements Fonte {
  readyState = 0
  onerror: ((e: Event) => void) | null = null
  fechada = false
  private ls = new Map<string, ((e: MessageEvent) => void)[]>()
  constructor(readonly url: string) {}
  addEventListener(tipo: string, f: (e: MessageEvent) => void) {
    this.ls.set(tipo, [...(this.ls.get(tipo) ?? []), f])
  }
  close() {
    this.fechada = true
    this.readyState = 2
  }
  manda(tipo: string, dados: unknown, id = '') {
    this.readyState = 1
    const ev = new MessageEvent(tipo, { data: JSON.stringify(dados), lastEventId: id })
    for (const f of this.ls.get(tipo) ?? []) f(ev)
  }
  mandaCru(tipo: string, data: string) {
    for (const f of this.ls.get(tipo) ?? []) f(new MessageEvent(tipo, { data }))
  }
  /** o navegador perdeu a conexão: `desistiu` é o 502 ou 401, em que ele não tenta de novo */
  cai(desistiu = false) {
    this.readyState = desistiu ? 2 : 0
    this.onerror?.(new Event('error'))
  }
}

function monta() {
  const fontes: FonteFalsa[] = []
  const avisos: Aviso[] = []
  const conexao: string[] = []
  const recargas: MotivoRecarga[] = []
  const relogios: { f: () => void; ms: number }[] = []
  const tr = new TempoReal('/api/w/ws1/events', {
    abre: (url) => {
      const f = new FonteFalsa(url)
      fontes.push(f)
      return f
    },
    aviso: (a) => avisos.push(a),
    conexao: (c) => conexao.push(c),
    recarga: (m) => recargas.push(m),
    espera: (f, ms) => {
      relogios.push({ f, ms })
      return relogios.length as unknown as ReturnType<typeof setTimeout>
    },
    cancela: () => {},
  })
  tr.liga()
  const ultima = () => fontes[fontes.length - 1] as FonteFalsa
  return { tr, fontes, avisos, conexao, recargas, relogios, ultima }
}

const aviso = (id: string) => ({ tipo: 'agendada', id }) as unknown as Aviso

describe('tempo real que retoma', () => {
  test('primeira conexão não relê nada', () => {
    const t = monta()
    t.ultima().manda('pronto', {})
    expect(t.conexao).toEqual(['ligada'])
    expect(t.recargas).toEqual([])
  })

  test('queda comum: o navegador reconecta sozinho, o servidor reenvia e nada é relido', () => {
    const t = monta()
    const f = t.ultima()
    f.manda('pronto', {})
    f.manda('aviso', aviso('a'), 'abcd1234.1')
    f.cai()
    expect(t.conexao).toEqual(['ligada', 'caiu'])
    // o mesmo EventSource volta com o Last-Event-ID e recebe o que faltou
    f.manda('pronto', {})
    f.manda('aviso', aviso('b'), 'abcd1234.2')
    expect(t.fontes).toHaveLength(1)
    expect(t.avisos).toHaveLength(2)
    expect(t.recargas).toEqual([])
    expect(t.conexao).toEqual(['ligada', 'caiu', 'ligada'])
  })

  test('o servidor manda recarregue: a tela relê com o motivo dele', () => {
    const t = monta()
    const f = t.ultima()
    f.manda('pronto', {})
    f.cai()
    f.manda('pronto', {})
    f.manda('recarregue', { motivo: 'outro-servidor' })
    expect(t.recargas).toEqual(['outro-servidor'])
  })

  test('motivo estranho vira desconhecido', () => {
    const t = monta()
    t.ultima().manda('recarregue', { motivo: 'apaga-tudo' })
    expect(t.recargas).toEqual(['desconhecido'])
  })

  test('o navegador desiste: reabre com espera crescente e relê uma vez quando volta', () => {
    const t = monta()
    t.ultima().manda('pronto', {})
    t.ultima().cai(true)
    expect(t.fontes[0]?.fechada).toBe(true)
    expect(t.relogios.map((r) => r.ms)).toEqual([1000])
    t.relogios[0]?.f()
    expect(t.fontes).toHaveLength(2)
    // falhou de novo antes de abrir
    t.ultima().cai(true)
    expect(t.relogios.map((r) => r.ms)).toEqual([1000, 2000])
    t.relogios[1]?.f()
    t.ultima().manda('pronto', {})
    expect(t.recargas).toEqual(['reaberta'])
    // depois de voltar, a espera recomeça do início
    t.ultima().cai(true)
    expect(t.relogios[2]?.ms).toBe(1000)
  })

  test('desistiu antes da primeira conexão: reabre sem reler (o painel acabou de carregar)', () => {
    const t = monta()
    t.ultima().cai(true)
    t.relogios[0]?.f()
    t.ultima().manda('pronto', {})
    expect(t.recargas).toEqual([])
  })

  test('fechar o workspace para de reabrir e ignora a fonte velha', () => {
    const t = monta()
    const f = t.ultima()
    f.manda('pronto', {})
    t.tr.fecha()
    expect(f.fechada).toBe(true)
    f.onerror?.(new Event('error'))
    f.manda('aviso', aviso('x'), 'abcd1234.9')
    expect(t.relogios).toHaveLength(0)
    expect(t.avisos).toHaveLength(0)
  })

  test('aviso ilegível não derruba o tempo real', () => {
    const t = monta()
    expect(() => t.ultima().mandaCru('aviso', '{quebrado')).not.toThrow()
    expect(t.avisos).toHaveLength(0)
  })

  test('espera para reabrir tem teto de 30 s', () => {
    expect(esperaReabrir(0)).toBe(1000)
    expect(esperaReabrir(3)).toBe(8000)
    expect(esperaReabrir(20)).toBe(30_000)
  })
})
