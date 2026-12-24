import { describe, expect, test } from 'bun:test'
import type { Notice } from '@broto/types'
import { Central, MAX_AGE_MS, MAX_NOTICES } from './events'

const av = (n: number) => ({ tipo: 'escopo', conversaId: `c${n}`, agenteId: 'a' }) as unknown as Notice

/** Pega o id que a central deu a cada aviso. */
const ids = (c: Central, ws: string) => {
  const lista: string[] = []
  c.ouve(ws, (_a, id) => lista.push(id))
  return lista
}

describe('hub: resuming notices (#694)', () => {
  test('each notice goes out with an increasing id per workspace', () => {
    const c = new Central()
    const w1 = ids(c, 'w1')
    const w2 = ids(c, 'w2')
    c.notify('w1', av(1))
    c.notify('w1', av(2))
    c.notify('w2', av(3))
    expect(w1.map((x) => Number(x.split('.')[1]))).toEqual([1, 2])
    expect(w2.map((x) => Number(x.split('.')[1]))).toEqual([1])
  })

  test('resends only what was missed, in order and without duplicating', () => {
    const c = new Central()
    const l = ids(c, 'w')
    for (let i = 1; i <= 5; i++) c.notify('w', av(i))
    const r = c.since('w', l[1])
    expect('avisos' in r && r.avisos.map((x) => x.id)).toEqual(l.slice(2, 5))
    const igual = c.since('w', l[4])
    expect('avisos' in igual && igual.avisos).toEqual([])
  })

  test('without Last-Event-ID it resends nothing', () => {
    const c = new Central()
    c.notify('w', av(1))
    expect(c.since('w', null)).toEqual({ avisos: [] })
  })

  test('keeps at most 500 notices per workspace', () => {
    const c = new Central()
    const l = ids(c, 'w')
    for (let i = 1; i <= MAX_NOTICES + 50; i++) c.notify('w', av(i))
    // guarda do 51º ao 550º: quem viu o 51º ainda recebe os 499 seguintes; quem parou no 40º perdeu avisos
    const dentro = c.since('w', l[50])
    expect('avisos' in dentro && dentro.avisos.length).toBe(MAX_NOTICES - 1)
    expect(c.since('w', l[39])).toEqual({ motivo: 'fora-da-janela' })
  })

  test('discards what is past 5 minutes', () => {
    let t = 1_000_000
    const c = new Central(() => t)
    const l = ids(c, 'w')
    c.notify('w', av(1))
    t += MAX_AGE_MS + 1
    c.notify('w', av(2))
    // o aviso 1 já saiu, mas quem viu o 1 não perdeu nada
    const r = c.since('w', l[0])
    expect('avisos' in r && r.avisos.length).toBe(1)
    t += MAX_AGE_MS + 1
    c.notify('w', av(3))
    expect(c.since('w', 'aaaaaaaa.0')).toEqual({ motivo: 'desconhecido' })
    expect(c.since('w', l[0])).toEqual({ motivo: 'fora-da-janela' })
  })

  test('malformed id, from another workspace, from another server or from the future becomes reload', () => {
    const c = new Central()
    const w = ids(c, 'w')
    const o = ids(c, 'outro')
    c.notify('w', av(1))
    c.notify('outro', av(2))
    expect('motivo' in c.since('w', 'lixo')).toBe(true)
    expect('motivo' in c.since('w', '1; DROP')).toBe(true)
    expect('motivo' in c.since('w', o[0])).toBe(true)
    expect('motivo' in c.since('w', 'deadbeef.1')).toBe(true)
    expect('motivo' in c.since('w', w[0]?.replace(/\.\d+$/, '.99'))).toBe(true)
    // um workspace que nunca teve aviso também não casa
    expect('motivo' in c.since('novo', w[0])).toBe(true)
    // servidor reiniciado: central nova, id velho
    expect('motivo' in new Central().since('w', w[0])).toBe(true)
  })

  test('a listener that throws does not stop the others from receiving', () => {
    const c = new Central()
    c.ouve('w', () => {
      throw new Error('quebrou')
    })
    const recebidos = ids(c, 'w')
    expect(() => c.notify('w', av(1))).not.toThrow()
    expect(recebidos).toHaveLength(1)
  })
})
