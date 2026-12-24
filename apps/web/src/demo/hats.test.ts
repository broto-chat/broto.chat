import { expect, test } from 'bun:test'
import { isBrotoHat, withoutHat } from './hats'

test('the demo answers the Broto hats without going to disk', async () => {
  expect(isBrotoHat('file:///pasta/dist-demo/broto/chapeus/natal.json')).toBe(true)
  expect(isBrotoHat('https://broto.chat/chapeus/bruxa.json?v=2')).toBe(true)
  expect(isBrotoHat('/api/painel')).toBe(false)
  expect(isBrotoHat('/chapeus/natal.malha')).toBe(false)
  expect((await withoutHat()).status).toBe(404)
})
