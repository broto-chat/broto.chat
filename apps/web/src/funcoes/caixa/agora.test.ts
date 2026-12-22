import { describe, expect, test } from 'bun:test'
import type { Execucao } from '@broto/tipos'
import { agoraAVista } from './agora'

const ex = (id: string, estado: Execucao['estado'], criadoEm: number) =>
  ({ id, estado, criadoEm }) as Execucao

describe('trabalhando agora no Início', () => {
  test('rodando primeiro, a fila depois, e só 3 à vista até pedir tudo', () => {
    const ativas = [
      ex('f1', 'queued', 1),
      ex('r2', 'running', 5),
      ex('r1', 'running', 2),
      ex('f2', 'queued', 3),
      ex('r3', 'running', 9),
    ]
    const curto = agoraAVista(ativas, false)
    expect(curto.lista.map((e) => e.id)).toEqual(['r1', 'r2', 'r3'])
    expect(curto.escondidas).toBe(2)
    expect(curto.naFila).toBe(2)
    expect(agoraAVista(ativas, true).lista.map((e) => e.id)).toEqual(['r1', 'r2', 'r3', 'f1', 'f2'])
  })
})
