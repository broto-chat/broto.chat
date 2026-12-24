import { expect, test } from 'bun:test'
import { rollbackReport, shouldNotify } from './undoneVersion'

const rollback = { de: '0.3.0', para: '0.2.0', em: 1, avisada: false }

test('warns only when the rollback exists and has not been counted yet', () => {
  expect(shouldNotify(rollback)).toBe(true)
  expect(shouldNotify({ ...rollback, avisada: true })).toBe(false)
  expect(shouldNotify(null)).toBe(false)
  expect(shouldNotify(undefined)).toBe(false)
})

test('the report carries versions and platform, with no personal data', () => {
  expect(rollbackReport(rollback, 'darwin')).toEqual({
    tipo: 'atualizacao-desfeita',
    mensagem: 'version 0.3.0 undone, went back to 0.2.0',
    onde: 'darwin',
  })
})
