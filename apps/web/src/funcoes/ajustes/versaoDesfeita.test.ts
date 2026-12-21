import { expect, test } from 'bun:test'
import { deveAvisar, relatoDaVolta } from './versaoDesfeita'

const volta = { de: '0.3.0', para: '0.2.0', em: 1, avisada: false }

test('avisa só quando a volta existe e ainda não foi contada', () => {
  expect(deveAvisar(volta)).toBe(true)
  expect(deveAvisar({ ...volta, avisada: true })).toBe(false)
  expect(deveAvisar(null)).toBe(false)
  expect(deveAvisar(undefined)).toBe(false)
})

test('o relatório leva versões e plataforma, sem dado pessoal', () => {
  expect(relatoDaVolta(volta, 'darwin')).toEqual({
    tipo: 'atualizacao-desfeita',
    mensagem: 'version 0.3.0 undone, went back to 0.2.0',
    onde: 'darwin',
  })
})
