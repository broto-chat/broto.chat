import { expect, test } from 'bun:test'
import { textoDasNotas } from './notas-lancamento'

test('becomes a list, with or without the tag v', () => {
  const texto = textoDasNotas('v0.2.36')
  expect(texto.startsWith("## What's new\n\n- ")).toBe(true)
  expect(texto).toBe(textoDasNotas('0.2.36'))
})

test('a version with no notes gives empty', () => {
  expect(textoDasNotas('v9.9.9')).toBe('')
})
