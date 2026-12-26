import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import { api } from '../../client/api'
import { currentRecording, finishMeeting, SlowStartError, startMeeting, voiceWait } from './recordMeeting'

const scope = globalThis as { AudioContext?: unknown }
const originalContext = scope.AudioContext
const hadWindow = 'window' in globalThis
const originalDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices')

afterEach(() => {
  scope.AudioContext = originalContext
  if (!hadWindow) delete (globalThis as { window?: unknown }).window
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

const node = () => ({ connect: (next: unknown) => next, disconnect() {}, gain: { value: 0 } })

class FakeAudio {
  sampleRate = 48_000
  destination = {}
  state = 'running'
  createMediaStreamSource = node
  createScriptProcessor = node
  createGain = node
  resume = async () => {}
  close = async () => {}
}

const stream = () => {
  const track = { readyState: 'live', addEventListener() {}, stop() {} }
  return { getTracks: () => [track], getAudioTracks: () => [track], getVideoTracks: () => [] }
}

function browser(screen: () => Promise<unknown>) {
  const asked: string[] = []
  if (!hadWindow) (globalThis as { window?: unknown }).window = {}
  scope.AudioContext = FakeAudio
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getDisplayMedia: () => {
        asked.push('screen')
        return screen()
      },
      getUserMedia: async () => {
        asked.push('microphone')
        return stream()
      },
    },
  })
  return asked
}

const engine = { transcreve: true, local: false, locais: [] } as never

describe('recording a meeting on a slow server', () => {
  const waits = { ...voiceWait }
  beforeEach(() => {
    voiceWait.unknownMs = 20
    voiceWait.knownMs = 5
  })
  afterEach(() => {
    Object.assign(voiceWait, waits)
  })

  test('asks for nothing, and trying again records once the server has answered', async () => {
    const asked = browser(async () => {
      throw new DOMException('denied', 'NotAllowedError')
    })
    let answer: (v: never) => void = () => {}
    const slow = new Promise<never>((ok) => {
      answer = ok
    })
    const voice = spyOn(api, 'voz').mockReturnValue(slow)
    const create = spyOn(api, 'criaReuniao').mockResolvedValue({ id: 'm1', titulo: 'Weekly' } as never)
    const end = spyOn(api, 'terminaReuniao').mockResolvedValue({} as never)
    try {
      await expect(startMeeting('slow', 'Weekly')).rejects.toBeInstanceOf(SlowStartError)
      expect(asked).toEqual([])
      expect(create).not.toHaveBeenCalled()
      answer(engine)
      await slow
      await startMeeting('slow', 'Weekly')
      expect(asked).toEqual(['screen', 'microphone'])
      await finishMeeting()
    } finally {
      voice.mockRestore()
      create.mockRestore()
      end.mockRestore()
    }
  })

  test('does not record only the microphone when the browser says the click expired', async () => {
    const asked = browser(async () => {
      throw new DOMException('requires transient activation', 'InvalidStateError')
    })
    const voice = spyOn(api, 'voz').mockResolvedValue(engine)
    const create = spyOn(api, 'criaReuniao')
    try {
      await expect(startMeeting('expired', 'Weekly')).rejects.toBeInstanceOf(SlowStartError)
      expect(asked).toEqual(['screen'])
      expect(create).not.toHaveBeenCalled()
    } finally {
      voice.mockRestore()
      create.mockRestore()
    }
  })

  test('keeps the permission notice when the person denies the screen', async () => {
    browser(async () => {
      throw new DOMException('denied', 'NotAllowedError')
    })
    const voice = spyOn(api, 'voz').mockResolvedValue(engine)
    const create = spyOn(api, 'criaReuniao').mockResolvedValue({ id: 'm2', titulo: 'Weekly' } as never)
    const end = spyOn(api, 'terminaReuniao').mockResolvedValue({} as never)
    try {
      await startMeeting('denied', 'Weekly')
      expect(currentRecording()?.fontes.outros).toBe('recusado')
      await finishMeeting()
    } finally {
      voice.mockRestore()
      create.mockRestore()
      end.mockRestore()
    }
  })
})
