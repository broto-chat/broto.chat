import { describe, expect, test } from 'bun:test'
import { Andamento, confereConexao, vigiaSono } from '../src/sleep'

const semRelogio = () => ({ para: () => {} })

describe('sleep watchdog', () => {
  test('on-time beats do not count as sleep', () => {
    let t = 0
    const acordou: number[] = []
    const v = vigiaSono({ acordou: (ms) => acordou.push(ms), agora: () => t, agenda: semRelogio })
    for (let i = 0; i < 10; i++) {
      t += 5_000
      v.confere()
    }
    // um atraso pequeno (máquina ocupada) também não
    t += 12_000
    v.confere()
    expect(acordou).toEqual([])
  })

  test('a large clock jump reports that it woke up and how long it slept', () => {
    let t = 0
    const acordou: number[] = []
    const v = vigiaSono({ acordou: (ms) => acordou.push(ms), agora: () => t, agenda: semRelogio })
    t += 5_000
    v.confere()
    t += 5_000 + 3_600_000
    v.confere()
    expect(acordou).toEqual([3_600_000])
    // depois de acordar, volta ao ritmo normal
    t += 5_000
    v.confere()
    expect(acordou).toHaveLength(1)
  })

  test('stop turns off the clock', () => {
    let parou = false
    const v = vigiaSono({ acordou: () => {}, agenda: () => ({ para: () => (parou = true) }) })
    v.para()
    expect(parou).toBe(true)
  })
})

describe('orders in progress', () => {
  test('the response goes back over the same connection the order arrived on', () => {
    const a = new Andamento(() => 0)
    const c1 = a.novaConexao()
    a.comeca(c1, 'o1', 'exec')
    expect(a.termina(c1, 'o1')).toBe(true)
    expect(a.total).toBe(0)
  })

  test('a dropped connection leaves its orders interrupted and removes them from the list', () => {
    const a = new Andamento(() => 7)
    const c1 = a.novaConexao()
    a.comeca(c1, 'o1', 'exec')
    a.comeca(c1, 'o2', 'tela')
    expect(a.interrompidas(c1).map((o) => [o.id, o.tipo, o.desde])).toEqual([
      ['o1', 'exec', 7],
      ['o2', 'tela', 7],
    ])
    // uma ordem que nunca termina não fica na lista para sempre
    expect(a.total).toBe(0)
  })

  test('a late response does not go to the new connection', () => {
    const a = new Andamento()
    const c1 = a.novaConexao()
    a.comeca(c1, 'o1', 'exec')
    const c2 = a.novaConexao()
    expect(a.termina(c1, 'o1')).toBe(false)
    expect(a.interrompidas(c2)).toEqual([])
    expect(a.total).toBe(0)
  })

  test('same id on two connections (server restarted): one does not erase or swallow the other', () => {
    const a = new Andamento()
    const c1 = a.novaConexao()
    a.comeca(c1, 'o1', 'exec')
    const c2 = a.novaConexao()
    a.comeca(c2, 'o1', 'tela')
    expect(a.total).toBe(2)
    // o o1 velho termina primeiro: não responde e não mexe no novo
    expect(a.termina(c1, 'o1')).toBe(false)
    expect(a.total).toBe(1)
    // o o1 novo ainda responde pela conexão dele
    expect(a.termina(c2, 'o1')).toBe(true)
    expect(a.total).toBe(0)
  })

  test('unknown id is not answered', () => {
    const a = new Andamento()
    const c1 = a.novaConexao()
    expect(a.termina(c1, 'nada')).toBe(false)
  })
})

describe('clock that jumped without sleeping', () => {
  test('checks the connection: if it answers it stays; if it does not answer or is closed, it reconnects', async () => {
    expect(await confereConexao({ n: 1, manda: () => true, esperaPong: async () => true })).toBe(true)
    expect(await confereConexao({ n: 2, manda: () => true, esperaPong: async () => false })).toBe(false)
    let esperou = false
    const fechada = await confereConexao({
      n: 3,
      manda: () => false,
      esperaPong: async () => {
        esperou = true
        return true
      },
    })
    expect(fechada).toBe(false)
    expect(esperou).toBe(false)
  })
})
