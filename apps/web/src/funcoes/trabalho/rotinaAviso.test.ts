import { expect, test } from 'bun:test'
import { fraseDoAviso } from './rotinaAviso'

test('repositório privado pede para conectar o GitHub', () => {
  expect(fraseDoAviso('repositório privado: conecte o GitHub')).toBe(
    'Repositório privado: conecte o GitHub for this routine to run.',
  )
})

test('outros motivos só ganham inicial maiúscula e ponto', () => {
  expect(fraseDoAviso('o GitHub limitou as leituras agora')).toBe('O GitHub limitou as leituras agora.')
  expect(fraseDoAviso('')).toBe('')
})

test('o motivo em inglês também pede para conectar o GitHub', () => {
  expect(fraseDoAviso('private repository: connect GitHub')).toBe(
    'Private repository: connect GitHub for this routine to run.',
  )
})
