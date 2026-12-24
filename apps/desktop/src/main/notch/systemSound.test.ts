import { describe, expect, test } from 'bun:test'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { readSoundLine, SystemSound } from './systemSound'

describe('leLinhaSom', () => {
  test('state and audio', () => {
    expect(
      readSoundLine('{"tipo":"estado","estado":"religando","fone":true,"motivo":"the output changed"}'),
    ).toEqual({
      tipo: 'estado',
      estado: 'religando',
      fone: true,
      motivo: 'the output changed',
    })
    const pcm = Buffer.from([1, 0, 2, 0])
    const a = readSoundLine(`{"tipo":"audio","ms":120,"pcm":"${pcm.toString('base64')}"}`)
    expect(a?.tipo === 'audio' && [a.ms, [...a.pcm]]).toEqual([120, [1, 0, 2, 0]])
  })

  test('what is not understood becomes null', () => {
    expect(readSoundLine('lixo')).toBeNull()
    expect(readSoundLine('{"tipo":"estado","estado":"apagado"}')).toBeNull()
    // 16-bit PCM does not have an odd number of bytes
    expect(readSoundLine(`{"tipo":"audio","ms":0,"pcm":"${Buffer.from([1]).toString('base64')}"}`)).toBeNull()
  })
})

function fakeProc() {
  const stdout = new PassThrough()
  const p = new EventEmitter() as unknown as ChildProcessWithoutNullStreams & {
    escrito: string[]
    saida: PassThrough
  }
  const stdin = new PassThrough()
  const written: string[] = []
  stdin.on('data', (d) => written.push(String(d)))
  Object.assign(p, {
    stdin,
    stdout,
    saida: stdout,
    stderr: new PassThrough(),
    escrito: written,
    kill: () => true,
  })
  return p
}

test('turns on, relays split lines, and warns when the helper exits midway', async () => {
  const p = fakeProc()
  const states: string[] = []
  const audios: number[] = []
  const sound = new SystemSound({
    liga: () => p,
    aoEstado: (e) => states.push(e.estado),
    aoAudio: (ms) => audios.push(ms),
  })
  expect(sound.start()).toBe(true)
  await Bun.sleep(1)
  expect(p.escrito.join('')).toContain('"comeca"')
  expect(p.escrito.join('')).toContain('"idioma":"en"')
  p.saida.write('{"tipo":"estado","estado":"ouv')
  p.saida.write('indo","fone":false}\n{"tipo":"audio","ms":40,"pcm":"AAA="}\n')
  await Bun.sleep(1)
  expect(states).toEqual(['ouvindo'])
  expect(audios).toEqual([40])
  p.emit('exit', 0)
  expect(states).toEqual(['ouvindo', 'indisponivel'])
  expect(sound.ligado).toBe(false)
})

test('without a helper, it does not turn on', () => {
  const sound = new SystemSound({ liga: () => null, aoEstado: () => {}, aoAudio: () => {} })
  expect(sound.start()).toBe(false)
})
