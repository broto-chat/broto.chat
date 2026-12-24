import { describe, expect, test } from 'bun:test'
import '../common/i18n'
import {
  type Armazem,
  abre,
  apaga,
  apagaDaConta,
  apagaDaConversa,
  type ChaveRascunho,
  daLista,
  EXPIRE_MS,
  guarda,
  keyOf,
  MAXIMUM,
  podaSemAcesso,
  readAll,
  STORAGE_KEY,
  trocaDeConversa,
  wasWhen,
} from './draft'

function storage(): Armazem & { dados: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    dados: data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v)
    },
    removeItem: (k) => {
      data.delete(k)
    },
  }
}

const ch = (
  conversation: string,
  thread: string | null = null,
  person = 'ana',
  ws = 'w1',
): ChaveRascunho => ({
  pessoa: person,
  ws,
  conversa: conversation,
  thread,
})
const T0 = new Date(2026, 11, 12, 10, 0).getTime()

describe('chaves', () => {
  test('account, workspace, conversation and thread separate the drafts', () => {
    const a = storage()
    guarda(a, ch('c1'), 'top', T0)
    guarda(a, ch('c1', 't1'), 'in thread', T0)
    guarda(a, ch('c1', null, 'beto'), 'beto draft', T0)
    guarda(a, ch('c1', null, 'ana', 'w2'), 'other ws', T0)
    expect(abre(a, ch('c1'), T0)?.texto).toBe('top')
    expect(abre(a, ch('c1', 't1'), T0)?.texto).toBe('in thread')
    expect(abre(a, ch('c1', null, 'beto'), T0)?.texto).toBe('beto draft')
    expect(abre(a, ch('c1', null, 'ana', 'w2'), T0)?.texto).toBe('other ws')
    expect(abre(a, ch('c2'), T0)).toBeNull()
    expect(keyOf(ch('c1'))).not.toBe(keyOf(ch('c1', 't1')))
  })

  test('an empty field deletes the draft', () => {
    const a = storage()
    guarda(a, ch('c1'), 'oi', T0)
    guarda(a, ch('c1'), '   ', T0)
    expect(abre(a, ch('c1'), T0)).toBeNull()
    expect(a.dados.has(STORAGE_KEY)).toBe(false)
  })

  test('deleting removes only that one', () => {
    const a = storage()
    guarda(a, ch('c1'), 'um', T0)
    guarda(a, ch('c2'), 'two', T0)
    apaga(a, ch('c1'), T0)
    expect(abre(a, ch('c1'), T0)).toBeNull()
    expect(abre(a, ch('c2'), T0)?.texto).toBe('two')
  })

  test('plain text, with line breaks, and a broken store becomes empty', () => {
    const a = storage()
    guarda(a, ch('c1'), 'line 1\nline 2', T0)
    expect(abre(a, ch('c1'), T0)?.texto).toBe('line 1\nline 2')
    a.dados.set(STORAGE_KEY, '{broken')
    expect(readAll(a, T0)).toEqual({})
  })
})

describe('expiry and limit', () => {
  test('expires in 30 days', () => {
    const a = storage()
    guarda(a, ch('c1'), 'old', T0)
    expect(abre(a, ch('c1'), T0 + EXPIRE_MS)?.texto).toBe('old')
    expect(abre(a, ch('c1'), T0 + EXPIRE_MS + 1)).toBeNull()
  })

  test('keeps at most 100, discarding the oldest', () => {
    const a = storage()
    for (let i = 0; i < MAXIMUM + 5; i++) guarda(a, ch(`c${i}`), `t${i}`, T0 + i)
    expect(Object.keys(readAll(a, T0 + 200))).toHaveLength(MAXIMUM)
    for (let i = 0; i < 5; i++) expect(abre(a, ch(`c${i}`), T0 + 200)).toBeNull()
    expect(abre(a, ch('c5'), T0 + 200)?.texto).toBe('t5')
    expect(abre(a, ch(`c${MAXIMUM + 4}`), T0 + 200)?.texto).toBe(`t${MAXIMUM + 4}`)
  })
})

describe('when it goes away', () => {
  test('signing out deletes all of that account, from any workspace', () => {
    const a = storage()
    guarda(a, ch('c1'), 'a', T0)
    guarda(a, ch('c2', 't1', 'ana', 'w2'), 'b', T0)
    guarda(a, ch('c1', null, 'beto'), 'beto draft', T0)
    apagaDaConta(a, 'ana', T0)
    expect(abre(a, ch('c1'), T0)).toBeNull()
    expect(abre(a, ch('c2', 't1', 'ana', 'w2'), T0)).toBeNull()
    expect(abre(a, ch('c1', null, 'beto'), T0)?.texto).toBe('beto draft')
  })

  test('a deleted conversation takes its draft and the thread drafts', () => {
    const a = storage()
    guarda(a, ch('c1'), 'a', T0)
    guarda(a, ch('c1', 't1'), 'b', T0)
    guarda(a, ch('c2'), 'c', T0)
    apagaDaConversa(a, 'w1', 'c1', T0)
    expect(abre(a, ch('c1'), T0)).toBeNull()
    expect(abre(a, ch('c1', 't1'), T0)).toBeNull()
    expect(abre(a, ch('c2'), T0)?.texto).toBe('c')
  })

  test('no access: the draft of the conversation that left the list goes away', () => {
    const a = storage()
    guarda(a, ch('c1'), 'stays', T0)
    guarda(a, ch('c2'), 'sai', T0)
    guarda(a, ch('c3', null, 'ana', 'w2'), 'other ws', T0)
    podaSemAcesso(a, 'ana', 'w1', new Set(['c1']), T0)
    expect(abre(a, ch('c1'), T0)?.texto).toBe('stays')
    expect(abre(a, ch('c2'), T0)).toBeNull()
    expect(abre(a, ch('c3', null, 'ana', 'w2'), T0)?.texto).toBe('other ws')
  })
})

describe('conversation switch', () => {
  test('the text stays in A and B opens with its own draft, or empty', () => {
    const a = storage()
    guarda(a, ch('B'), 'draft of B', T0)
    // typing in A and switching to B
    expect(trocaDeConversa(a, ch('A'), 'half written in A', ch('B'), T0)?.texto).toBe('draft of B')
    // from B to C, without a draft: the field stays empty
    expect(trocaDeConversa(a, ch('B'), 'draft of B', ch('C'), T0)).toBeNull()
    // back to A, the text is there
    expect(trocaDeConversa(a, ch('C'), '', ch('A'), T0)?.texto).toBe('half written in A')
  })

  test('the thread switches like a conversation', () => {
    const a = storage()
    expect(trocaDeConversa(a, ch('A', 't1'), 'in t1', ch('A', 't2'), T0)).toBeNull()
    expect(trocaDeConversa(a, ch('A', 't2'), '', ch('A', 't1'), T0)?.texto).toBe('in t1')
    expect(abre(a, ch('A'), T0)).toBeNull()
  })

  test('clearing everything in A before leaving leaves no draft', () => {
    const a = storage()
    guarda(a, ch('A'), 'oi', T0)
    trocaDeConversa(a, ch('A'), '', ch('B'), T0)
    expect(abre(a, ch('A'), T0)).toBeNull()
  })
})

describe('side list', () => {
  test('only the top-level draft, of this person and this workspace, on one line', () => {
    const a = storage()
    guarda(a, ch('c1'), 'first\n  second', T0)
    guarda(a, ch('c2', 't1'), 'only in thread', T0)
    guarda(a, ch('c3', null, 'beto'), 'beto draft', T0)
    const l = daLista(a, 'ana', 'w1', T0)
    expect([...l]).toEqual([['c1', 'first second']])
  })
})

describe('when it was', () => {
  const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime()
  test('less than 1 h returns without a notice', () => {
    expect(wasWhen(at(12, 9, 30), at(12, 10))).toBeNull()
  })
  test('today, yesterday, weekday and date', () => {
    expect(wasWhen(at(12, 8, 5), at(12, 10))).toBe('Draft from today, 08:05')
    expect(wasWhen(at(11, 18, 40), at(12, 10))).toBe('Draft from yesterday, 18:40')
    // 12/12/2026 is a Saturday; 9/12, a Wednesday
    expect(wasWhen(at(9, 18, 40), at(12, 10))).toBe('Draft from Wednesday, 18:40')
    expect(wasWhen(at(3, 7, 0), at(12, 10))).toBe('Draft from Dec 3, 07:00')
  })
})
