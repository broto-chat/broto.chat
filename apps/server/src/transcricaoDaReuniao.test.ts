import { describe, expect, test } from 'bun:test'
import { clearTranscript, sideContext, stripEcho, worthRotating } from './meetingTranscript'

describe('clearTranscript', () => {
  test('a lone ghost phrase goes out', () => {
    expect(clearTranscript('Legendas pela comunidade Amara.org')).toBe('')
    expect(clearTranscript('Obrigado por assistir!')).toBe('')
    expect(clearTranscript('♪ ♪')).toBe('')
    expect(clearTranscript('Thank you.')).toBe('')
  })
  test('real speech stays, and the ghost at the end goes', () => {
    expect(clearTranscript('Obrigado pela reunião, nos vemos amanhã.')).toBe(
      'Obrigado pela reunião, nos vemos amanhã.',
    )
    expect(clearTranscript('Vamos fechar o orçamento em março. Obrigado por assistir.')).toBe(
      'Vamos fechar o orçamento em março.',
    )
  })
  test('repetition loop stays once', () => {
    expect(clearTranscript('e aí, e aí, e aí, e aí, e aí, tudo certo')).toBe('e aí, tudo certo')
  })
})

describe('stripEcho', () => {
  const sistema = 'O relatório sai na sexta, combinado? Depois a gente revisa.'
  test('a snippet that is only echo becomes null', () => {
    expect(stripEcho('relatório sai na sexta combinado', sistema)).toBeNull()
  })
  test('the person speech in the middle of the echo stays', () => {
    expect(stripEcho('o relatório sai na sexta beleza pode ser', sistema)).toBe('beleza pode ser')
  })
  test('a loose common word is not echo', () => {
    expect(stripEcho('Combinado, eu reviso antes.', sistema)).toBe('Combinado, eu reviso antes.')
  })
})

test('the context is the end of what the same side said before', () => {
  const trechos = [
    { quem: 'outros', inicioMs: 0, texto: 'Bom dia a todos.' },
    { quem: 'eu', inicioMs: 1000, texto: 'Oi.' },
    { quem: 'outros', inicioMs: 2000, texto: 'Vamos ao orçamento.' },
    { quem: 'outros', inicioMs: 9000, texto: 'Isto é depois.' },
  ]
  expect(sideContext(trechos, 'outros', 5000)).toBe('Bom dia a todos. Vamos ao orçamento.')
  expect(sideContext(trechos, 'outros', 5000, 15)).toBe('ao orçamento.')
})

test('the redone transcript does not replace the old one if it loses too much', () => {
  const longa = [{ texto: 'x'.repeat(600) }]
  expect(worthRotating(longa, [{ texto: 'x'.repeat(250) }])).toBe(false)
  expect(worthRotating(longa, [{ texto: 'x'.repeat(400) }])).toBe(true)
  // curta: perder pouco não importa
  expect(worthRotating([{ texto: 'x'.repeat(150) }], [{ texto: 'x'.repeat(20) }])).toBe(true)
})
