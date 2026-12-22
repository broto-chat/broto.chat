import { describe, expect, test } from 'bun:test'
import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { leLinhaSom, SomDoSistema } from './somDoSistema'

describe('leLinhaSom', () => {
  test('state and audio', () => {
    expect(
      leLinhaSom('{"tipo":"estado","estado":"religando","fone":true,"motivo":"the output changed"}'),
    ).toEqual({
      tipo: 'estado',
      estado: 'religando',
      fone: true,
      motivo: 'the output changed',
    })
    const pcm = Buffer.from([1, 0, 2, 0])
    const a = leLinhaSom(`{"tipo":"audio","ms":120,"pcm":"${pcm.toString('base64')}"}`)
    expect(a?.tipo === 'audio' && [a.ms, [...a.pcm]]).toEqual([120, [1, 0, 2, 0]])
  })

  test('what is not understood becomes null', () => {
    expect(leLinhaSom('lixo')).toBeNull()
    expect(leLinhaSom('{"tipo":"estado","estado":"apagado"}')).toBeNull()
    // 16-bit PCM does not have an odd number of bytes
    expect(leLinhaSom(`{"tipo":"audio","ms":0,"pcm":"${Buffer.from([1]).toString('base64')}"}`)).toBeNull()
  })
})

function procFalso() {
  const stdout = new PassThrough()
  const p = new EventEmitter() as unknown as ChildProcessWithoutNullStreams & {
    escrito: string[]
    saida: PassThrough
  }
  const stdin = new PassThrough()
  const escrito: string[] = []
  stdin.on('data', (d) => escrito.push(String(d)))
  Object.assign(p, { stdin, stdout, saida: stdout, stderr: new PassThrough(), escrito, kill: () => true })
  return p
}

test('turns on, relays split lines, and warns when the helper exits midway', async () => {
  const p = procFalso()
  const estados: string[] = []
  const audios: number[] = []
  const som = new SomDoSistema({
    liga: () => p,
    aoEstado: (e) => estados.push(e.estado),
    aoAudio: (ms) => audios.push(ms),
  })
  expect(som.comeca()).toBe(true)
  await Bun.sleep(1)
  expect(p.escrito.join('')).toContain('"comeca"')
  expect(p.escrito.join('')).toContain('"idioma":"en"')
  p.saida.write('{"tipo":"estado","estado":"ouv')
  p.saida.write('indo","fone":false}\n{"tipo":"audio","ms":40,"pcm":"AAA="}\n')
  await Bun.sleep(1)
  expect(estados).toEqual(['ouvindo'])
  expect(audios).toEqual([40])
  p.emit('exit', 0)
  expect(estados).toEqual(['ouvindo', 'indisponivel'])
  expect(som.ligado).toBe(false)
})

test('without a helper, it does not turn on', () => {
  const som = new SomDoSistema({ liga: () => null, aoEstado: () => {}, aoAudio: () => {} })
  expect(som.comeca()).toBe(false)
})
