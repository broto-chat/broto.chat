import { expect, test } from 'bun:test'
import { textoParaFalar } from './textoFalado'
import { lePcm } from './vozLocal'
import { escreveWav } from './wav'

test('speech skips code, links, tables and bullets', () => {
  const md = [
    '## Pronto',
    'Subi o **PR** com o `fix`. Veja [o PR](https://github.com/x/y/pull/1).',
    '```ts',
    'const a = 1',
    '```',
    '- primeiro item',
    '1. segundo item',
    '| a | b |',
    '|---|---|',
    '> quote',
    'Link solto: https://broto.chat/x',
  ].join('\n')
  expect(textoParaFalar(md)).toBe(
    'Pronto\nSubi o PR com o fix. Veja o PR.\nprimeiro item\nsegundo item\nquote\nLink solto:',
  )
})

test('the written WAV comes back the same through reading', () => {
  const amostras = new Float32Array([0, 0.5, -0.5, 1, -1])
  const pcm = lePcm(escreveWav(amostras, 24000))
  expect(pcm?.taxa).toBe(24000)
  expect([...(pcm?.amostras ?? [])].map((x) => Math.round(x * 100) / 100)).toEqual([0, 0.5, -0.5, 1, -1])
})
