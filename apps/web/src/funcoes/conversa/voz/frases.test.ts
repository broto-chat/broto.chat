import { expect, test } from 'bun:test'
import { frasesParaFalar } from './frases'

test('the first sentence comes out alone and short, so the voice starts soon', () => {
  const f = frasesParaFalar(
    'Done, I went through all of your login code. I found two problems. The first is the session that never expires. The second is the token that goes in the address.',
  )
  expect(f[0]).toBe('Done, I went through all of your login code.')
  expect(f.slice(1).join(' ')).toBe(
    'I found two problems. The first is the session that never expires. The second is the token that goes in the address.',
  )
})

test('short sentences at the start are joined until good to speak', () => {
  expect(frasesParaFalar('Hi. How are you? I have seen your request and I am starting right now.')[0]).toBe(
    'Hi. How are you? I have seen your request and I am starting right now.',
  )
})

test('a huge sentence is cut at a comma or a space, never mid-word', () => {
  const longa = `${'palavra, '.repeat(80)}fim.`
  const f = frasesParaFalar(longa)
  expect(f.every((p) => p.length <= 400)).toBe(true)
  expect(f.join(' ').replace(/\s+/g, ' ')).toBe(longa.replace(/\s+/g, ' ').trim())
})

test('empty text says nothing', () => {
  expect(frasesParaFalar('   ')).toEqual([])
})
