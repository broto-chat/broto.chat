import { expect, test } from 'bun:test'
import { withoutTrailingSlashes } from './trailingSlashes'

test('drops only the slashes at the end, in linear time', () => {
  expect(withoutTrailingSlashes('https://idp.example/a/b///')).toBe('https://idp.example/a/b')
  expect(withoutTrailingSlashes('////')).toBe('')
  const long = `${'/'.repeat(200_000)}x`
  expect(withoutTrailingSlashes(long)).toBe(long)
})
