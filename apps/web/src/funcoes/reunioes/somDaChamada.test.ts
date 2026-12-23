import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { silencioAntes, situacaoDoSom } from './gravaReuniao'

type Faixa = { kind: string; readyState: string; enabled: boolean; parou: boolean; stop: () => void }
const faixa = (kind: string, readyState = 'live'): Faixa => {
  const f: Faixa = { kind, readyState, enabled: true, parou: false, stop: () => {} }
  f.stop = () => {
    f.parou = true
  }
  return f
}
class FluxoFalso {
  constructor(readonly faixas: Faixa[] = []) {}
  getAudioTracks = () => this.faixas.filter((f) => f.kind === 'audio')
  getVideoTracks = () => this.faixas.filter((f) => f.kind === 'video')
  getTracks = () => this.faixas
}
const original = (globalThis as { MediaStream?: unknown }).MediaStream
beforeAll(() => {
  ;(globalThis as { MediaStream?: unknown }).MediaStream = FluxoFalso
})
afterAll(() => {
  ;(globalThis as { MediaStream?: unknown }).MediaStream = original
})
const fluxo = (...f: Faixa[]) => new FluxoFalso(f) as unknown as MediaStream

describe('situacaoDoSom', () => {
  test('live audio: listening, and the required video is dropped right away', () => {
    const v = faixa('video')
    const r = situacaoDoSom(fluxo(faixa('audio'), v), true)
    expect(r.situacao).toBe('ouvindo')
    expect(v.parou).toBe(true)
    expect(r.stream?.getTracks()).toHaveLength(1)
  })
  test('on Mac without permission the track arrives ended: no permission, and releases everything', () => {
    const v = faixa('video')
    const r = situacaoDoSom(fluxo(faixa('audio', 'ended'), v), true)
    expect(r).toEqual({ stream: null, situacao: 'recusado' })
    expect(v.parou).toBe(true)
  })
  test('in the browser, screen chosen without audio: no sound', () => {
    expect(situacaoDoSom(fluxo(faixa('video')), false).situacao).toBe('sem-som')
  })
})

describe('silencioAntes', () => {
  test('gap from the redone capture becomes silence; clock slack does not', () => {
    // 16 kHz: 1 s received, new block says 3 s: 2 s of silence before
    expect(silencioAntes(16_000, 3000)).toBe(32_000)
    expect(silencioAntes(16_000, 1050)).toBe(0)
    // late block does not go back in time
    expect(silencioAntes(16_000, 500)).toBe(0)
    // at most 10 min at a time
    expect(silencioAntes(0, 3_600_000)).toBe(16_000 * 600)
  })
})
