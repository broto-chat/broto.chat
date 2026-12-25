import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { api } from '../../client/api'
import { startMeeting } from './recordMeeting'

const scope = globalThis as { AudioContext?: unknown }
const originalContext = scope.AudioContext
const originalDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices')

afterEach(() => {
  scope.AudioContext = originalContext
  if (originalDevices) Object.defineProperty(navigator, 'mediaDevices', originalDevices)
  else delete (navigator as { mediaDevices?: unknown }).mediaDevices
})

describe('recording a meeting without a voice engine', () => {
  test('says so before asking for the screen, the sound or the microphone', async () => {
    const asked: string[] = []
    const ask = (what: string) => () => {
      asked.push(what)
      return Promise.reject(new Error('denied'))
    }
    scope.AudioContext = class {}
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getDisplayMedia: ask('screen'), getUserMedia: ask('microphone') },
    })
    const voice = spyOn(api, 'voz').mockResolvedValue({ transcreve: false, locais: [] } as never)
    try {
      await expect(startMeeting('w1', 'Weekly')).rejects.toThrow(/voice/i)
      expect(asked).toEqual([])
    } finally {
      voice.mockRestore()
    }
  })
})
