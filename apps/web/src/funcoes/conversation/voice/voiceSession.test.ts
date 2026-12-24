import { expect, test } from 'bun:test'
import { type Touch, type VoicePieces, VoiceSession, type VoiceState } from './voiceSession'

const RATE = 16000
const block = (amplitude: number) => {
  const b = new Float32Array(2048)
  for (let i = 0; i < b.length; i++) b[i] = amplitude * Math.sin(i / 3)
  return b
}

function build(o: { dito?: string[]; semFala?: boolean } = {}) {
  let receive: (a: Float32Array, t: number) => void = () => {}
  const states: VoiceState[] = []
  const sent: string[] = []
  const spoken: { texto: string; rapido: boolean }[] = []
  const touches: (Touch & { acaba: () => void; pausado: boolean; parado: boolean })[] = []
  const said = [...(o.dito ?? ['hi'])]
  const pieces: VoicePieces = {
    abreMicrofone: async (r) => {
      receive = r
      return () => {}
    },
    dita: async () => said.shift() ?? '',
    envia: async (t) => {
      sent.push(t)
    },
    fala: o.semFala
      ? null
      : async (text, quick) => {
          spoken.push({ texto: text, rapido: quick })
          return new Blob([text])
        },
    toca: () => {
      let finish = () => {}
      const t = {
        terminou: new Promise<void>((ok) => {
          finish = ok
        }),
        pausado: false,
        parado: false,
        pausa() {
          t.pausado = true
        },
        retoma() {
          t.pausado = false
        },
        para() {
          t.parado = true
        },
        acaba: () => finish(),
      }
      touches.push(t)
      return t
    },
    aoMudar: (e) => states.push(e),
    aoErro: (m) => {
      throw new Error(m)
    },
  }
  const session = new VoiceSession(pieces)
  const speech = (ms: number, amplitude = 0.2) => {
    for (let i = 0; i < Math.ceil((ms * RATE) / 1000 / 2048); i++) receive(block(amplitude), RATE)
  }
  return { sessao: session, estados: states, enviados: sent, falados: spoken, toques: touches, fala: speech }
}

const wait = () => new Promise((ok) => setTimeout(ok, 5))

test('speech, a one and a half second pause and the message goes to the conversation', async () => {
  const m = build({ dito: ['review the login for me'] })
  await m.sessao.start()
  m.fala(300, 0.001)
  m.fala(800)
  m.fala(1700, 0.001)
  await wait()
  expect(m.enviados).toEqual(['review the login for me'])
  expect(m.sessao.agora).toBe('pensando')
})

test('the reply is spoken sentence by sentence, the first quick, and the next is requested while playing', async () => {
  const m = build()
  await m.sessao.start()
  m.sessao.receiveResponse(
    'm1',
    'Done, I went through all of your login code. I found two problems. The first is the session that never expires.',
    Date.now(),
  )
  await wait()
  expect(m.sessao.agora).toBe('falando')
  expect(m.falados.map((f) => f.rapido)).toEqual([true, false])
  m.toques[0]?.acaba()
  await wait()
  expect(m.toques).toHaveLength(2)
  m.toques[1]?.acaba()
  await wait()
  expect(m.sessao.agora).toBe('ouvindo')
})

test('the same reply is not spoken twice', async () => {
  const m = build()
  await m.sessao.start()
  m.sessao.receiveResponse('m1', 'Any reply that is quite short, but passes the minimum.', Date.now())
  m.sessao.receiveResponse('m1', 'Any reply that is quite short, but passes the minimum.', Date.now())
  await wait()
  expect(m.falados).toHaveLength(1)
})

test('talking over pauses the reply; if it was only noise, it continues', async () => {
  const m = build({ dito: [''] })
  await m.sessao.start()
  m.sessao.receiveResponse('m1', 'Any reply that is quite short, but passes the minimum.', Date.now())
  await wait()
  m.fala(500, 0.3)
  expect(m.toques[0]?.pausado).toBe(true)
  expect(m.sessao.agora).toBe('ouvindo')
  m.fala(300)
  m.fala(1700, 0.001)
  await wait()
  expect(m.toques[0]?.pausado).toBe(false)
  expect(m.sessao.agora).toBe('falando')
})

test('talking over with words silences the reply and sends the new request', async () => {
  const m = build({ dito: ['espera, faz outra coisa'] })
  await m.sessao.start()
  m.sessao.receiveResponse('m1', 'Any reply that is quite short, but passes the minimum.', Date.now())
  await wait()
  m.fala(500, 0.3)
  m.fala(300)
  m.fala(1700, 0.001)
  await wait()
  expect(m.toques[0]?.parado).toBe(true)
  expect(m.enviados).toEqual(['espera, faz outra coisa'])
})

test('holding to talk, it only sends on release', async () => {
  const m = build({ dito: ['abre o PR'] })
  m.sessao.modo = 'segurar'
  await m.sessao.start()
  m.fala(800)
  m.fala(1700, 0.001)
  await wait()
  expect(m.enviados).toEqual([])
  m.sessao.holdToSpeak()
  m.fala(800)
  m.sessao.releaseToSpeak()
  await wait()
  expect(m.enviados).toEqual(['abre o PR'])
})

test('without spoken voice, the reply arrives and the session goes back to listening', async () => {
  const m = build({ semFala: true, dito: ['hi'] })
  await m.sessao.start()
  m.fala(300, 0.001)
  m.fala(800)
  m.fala(1700, 0.001)
  await wait()
  m.sessao.receiveResponse('m1', 'Hello!', Date.now())
  expect(m.sessao.agora).toBe('ouvindo')
})

test('ending stops everything', async () => {
  const m = build()
  await m.sessao.start()
  m.sessao.receiveResponse('m1', 'Any reply that is quite short, but passes the minimum.', Date.now())
  await wait()
  m.sessao.encerra()
  expect(m.toques[0]?.parado).toBe(true)
  expect(m.sessao.agora).toBe('parada')
})
