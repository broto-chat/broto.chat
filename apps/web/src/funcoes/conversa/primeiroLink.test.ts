import { expect, test } from 'bun:test'
import { primeiroLink } from './primeiroLink'

test('finds the first link outside code, without trailing punctuation', () => {
  expect(primeiroLink('See https://masp.org/acervo. And then https://b.com')).toBe('https://masp.org/acervo')
  expect(primeiroLink('the PR [#512](https://github.com/o/r/pull/512) passed')).toBe(
    'https://github.com/o/r/pull/512',
  )
  expect(primeiroLink('run `curl https://a.com` and\n```\nhttps://b.com\n```\nsee https://c.com!')).toBe(
    'https://c.com/',
  )
  expect(primeiroLink('no link at all')).toBeNull()
})

test('link to Broto itself does not become a preview', () => {
  expect(primeiroLink('olha https://broto.time/w/1/c/2?m=3', 'https://broto.time')).toBeNull()
  expect(primeiroLink('look at https://broto.time/w/1 and https://ex.com/x', 'https://broto.time')).toBe(
    'https://ex.com/x',
  )
})
