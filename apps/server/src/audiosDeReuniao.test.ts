import { expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { apagaAudios, guardaAudio, leAudio } from './audiosDeReuniao'

test('stores, reads and deletes the audio of a meeting; id that would leave the folder is refused', () => {
  const dir = pastaTemporaria('broto-audios-')
  try {
    guardaAudio(dir, 'r1', 'a1', new Uint8Array([1, 2, 3]))
    expect([...(leAudio(dir, 'r1', 'a1') ?? [])]).toEqual([1, 2, 3])
    expect(leAudio(dir, 'r1', 'a2')).toBeNull()
    expect(() => guardaAudio(dir, '../fora', 'a1', new Uint8Array([1]))).toThrow()
    expect(() => guardaAudio(dir, 'r1', '../../fora', new Uint8Array([1]))).toThrow()
    expect(() => leAudio(dir, 'r1', '../a1')).toThrow()
    expect(() => leAudio(dir, '..', 'a1')).toThrow()
    expect(() => apagaAudios(dir, '..')).toThrow()
    expect(() => apagaAudios(dir, 'r1/../..')).toThrow()
    expect([...(leAudio(dir, 'r1', 'a1') ?? [])]).toEqual([1, 2, 3])
    apagaAudios(dir, 'r1')
    expect(leAudio(dir, 'r1', 'a1')).toBeNull()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
