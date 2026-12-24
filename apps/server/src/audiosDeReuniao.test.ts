import { expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { temporaryFolder } from '@broto/types/temporary'
import { deleteAudios, readAudio, saveAudio } from './meetingAudios'

test('stores, reads and deletes the audio of a meeting; id that would leave the folder is refused', () => {
  const dir = temporaryFolder('broto-audios-')
  try {
    saveAudio(dir, 'r1', 'a1', new Uint8Array([1, 2, 3]))
    expect([...(readAudio(dir, 'r1', 'a1') ?? [])]).toEqual([1, 2, 3])
    expect(readAudio(dir, 'r1', 'a2')).toBeNull()
    expect(() => saveAudio(dir, '../fora', 'a1', new Uint8Array([1]))).toThrow()
    expect(() => saveAudio(dir, 'r1', '../../fora', new Uint8Array([1]))).toThrow()
    expect(() => readAudio(dir, 'r1', '../a1')).toThrow()
    expect(() => readAudio(dir, '..', 'a1')).toThrow()
    expect(() => deleteAudios(dir, '..')).toThrow()
    expect(() => deleteAudios(dir, 'r1/../..')).toThrow()
    expect([...(readAudio(dir, 'r1', 'a1') ?? [])]).toEqual([1, 2, 3])
    deleteAudios(dir, 'r1')
    expect(readAudio(dir, 'r1', 'a1')).toBeNull()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
