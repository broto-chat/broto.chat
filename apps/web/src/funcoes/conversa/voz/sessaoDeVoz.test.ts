import { expect, test } from 'bun:test'
import { type EstadoDaVoz, type PecasDaVoz, SessaoDeVoz, type Toque } from './sessaoDeVoz'

const TAXA = 16000
const bloco = (amplitude: number) => {
  const b = new Float32Array(2048)
  for (let i = 0; i < b.length; i++) b[i] = amplitude * Math.sin(i / 3)
  return b
}

function monta(o: { dito?: string[]; semFala?: boolean } = {}) {
  let recebe: (a: Float32Array, t: number) => void = () => {}
  const estados: EstadoDaVoz[] = []
  const enviados: string[] = []
  const falados: { texto: string; rapido: boolean }[] = []
  const toques: (Toque & { acaba: () => void; pausado: boolean; parado: boolean })[] = []
  const ditos = [...(o.dito ?? ['hi'])]
  const pecas: PecasDaVoz = {
    abreMicrofone: async (r) => {
      recebe = r
      return () => {}
    },
    dita: async () => ditos.shift() ?? '',
    envia: async (t) => {
      enviados.push(t)
    },
    fala: o.semFala
      ? null
      : async (texto, rapido) => {
          falados.push({ texto, rapido })
          return new Blob([texto])
        },
    toca: () => {
      let acaba = () => {}
      const t = {
        terminou: new Promise<void>((ok) => {
          acaba = ok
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
        acaba: () => acaba(),
      }
      toques.push(t)
      return t
    },
    aoMudar: (e) => estados.push(e),
    aoErro: (m) => {
      throw new Error(m)
    },
  }
  const sessao = new SessaoDeVoz(pecas)
  const fala = (ms: number, amplitude = 0.2) => {
    for (let i = 0; i < Math.ceil((ms * TAXA) / 1000 / 2048); i++) recebe(bloco(amplitude), TAXA)
  }
  return { sessao, estados, enviados, falados, toques, fala }
}

const espera = () => new Promise((ok) => setTimeout(ok, 5))

test('speech, a one and a half second pause and the message goes to the conversation', async () => {
  const m = monta({ dito: ['review the login for me'] })
  await m.sessao.comeca()
  m.fala(300, 0.001)
  m.fala(800)
  m.fala(1700, 0.001)
  await espera()
  expect(m.enviados).toEqual(['review the login for me'])
  expect(m.sessao.agora).toBe('pensando')
})

test('the reply is spoken sentence by sentence, the first quick, and the next is requested while playing', async () => {
  const m = monta()
  await m.sessao.comeca()
  m.sessao.recebeResposta(
    'm1',
    'Done, I went through all of your login code. I found two problems. The first is the session that never expires.',
    Date.now(),
  )
  await espera()
  expect(m.sessao.agora).toBe('falando')
  expect(m.falados.map((f) => f.rapido)).toEqual([true, false])
  m.toques[0]?.acaba()
  await espera()
  expect(m.toques).toHaveLength(2)
  m.toques[1]?.acaba()
  await espera()
  expect(m.sessao.agora).toBe('ouvindo')
})

test('the same reply is not spoken twice', async () => {
  const m = monta()
  await m.sessao.comeca()
  m.sessao.recebeResposta('m1', 'Any reply that is quite short, but passes the minimum.', Date.now())
  m.sessao.recebeResposta('m1', 'Any reply that is quite short, but passes the minimum.', Date.now())
  await espera()
  expect(m.falados).toHaveLength(1)
})

test('talking over pauses the reply; if it was only noise, it continues', async () => {
  const m = monta({ dito: [''] })
  await m.sessao.comeca()
  m.sessao.recebeResposta('m1', 'Any reply that is quite short, but passes the minimum.', Date.now())
  await espera()
  m.fala(500, 0.3)
  expect(m.toques[0]?.pausado).toBe(true)
  expect(m.sessao.agora).toBe('ouvindo')
  m.fala(300)
  m.fala(1700, 0.001)
  await espera()
  expect(m.toques[0]?.pausado).toBe(false)
  expect(m.sessao.agora).toBe('falando')
})

test('talking over with words silences the reply and sends the new request', async () => {
  const m = monta({ dito: ['espera, faz outra coisa'] })
  await m.sessao.comeca()
  m.sessao.recebeResposta('m1', 'Any reply that is quite short, but passes the minimum.', Date.now())
  await espera()
  m.fala(500, 0.3)
  m.fala(300)
  m.fala(1700, 0.001)
  await espera()
  expect(m.toques[0]?.parado).toBe(true)
  expect(m.enviados).toEqual(['espera, faz outra coisa'])
})

test('holding to talk, it only sends on release', async () => {
  const m = monta({ dito: ['abre o PR'] })
  m.sessao.modo = 'segurar'
  await m.sessao.comeca()
  m.fala(800)
  m.fala(1700, 0.001)
  await espera()
  expect(m.enviados).toEqual([])
  m.sessao.seguraParaFalar()
  m.fala(800)
  m.sessao.soltaParaFalar()
  await espera()
  expect(m.enviados).toEqual(['abre o PR'])
})

test('without spoken voice, the reply arrives and the session goes back to listening', async () => {
  const m = monta({ semFala: true, dito: ['hi'] })
  await m.sessao.comeca()
  m.fala(300, 0.001)
  m.fala(800)
  m.fala(1700, 0.001)
  await espera()
  m.sessao.recebeResposta('m1', 'Hello!', Date.now())
  expect(m.sessao.agora).toBe('ouvindo')
})

test('ending stops everything', async () => {
  const m = monta()
  await m.sessao.comeca()
  m.sessao.recebeResposta('m1', 'Any reply that is quite short, but passes the minimum.', Date.now())
  await espera()
  m.sessao.encerra()
  expect(m.toques[0]?.parado).toBe(true)
  expect(m.sessao.agora).toBe('parada')
})
