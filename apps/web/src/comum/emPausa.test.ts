import { describe, expect, test } from 'bun:test'
import type { Execucao } from '@broto/tipos'
import { emPausa, quandoVolta, vaiComecar } from './emPausa'

const ex = (o: Partial<Execucao>) => ({ estado: 'na_fila', tentarEm: null, ...o }) as Execucao
const agora = Date.UTC(2026, 11, 17, 22, 0)

describe('emPausa', () => {
  test('na fila esperando a hora de voltar fica em pausa', () => {
    expect(emPausa(ex({ tentarEm: agora + 3 * 3_600_000 }), agora)).toBe(true)
  })

  test('na fila para começar já, ou rodando, não está em pausa', () => {
    expect(emPausa(ex({}), agora)).toBe(false)
    expect(emPausa(ex({ tentarEm: agora + 30_000 }), agora)).toBe(false)
    expect(emPausa(ex({ estado: 'rodando', tentarEm: agora + 3_600_000 }), agora)).toBe(false)
  })

  test('vai começar só quem está na fila sem hora marcada para depois', () => {
    expect(vaiComecar(ex({}), agora)).toBe(true)
    expect(vaiComecar(ex({ tentarEm: agora + 3_600_000 }), agora)).toBe(false)
    expect(vaiComecar(ex({ estado: 'rodando' }), agora)).toBe(false)
  })

  test('diz quando volta, com o dia quando não é hoje', () => {
    expect(quandoVolta(ex({ tentarEm: agora + 3_600_000 }), 'UTC', agora)).toBe('back at 11:00 PM')
    expect(quandoVolta(ex({ tentarEm: agora + 3.5 * 3_600_000 }), 'UTC', agora)).toBe(
      'back tomorrow at 01:30 AM',
    )
  })
})
