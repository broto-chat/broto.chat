import { describe, expect, test } from 'bun:test'
import { useState } from 'react'
import { renderToString } from 'react-dom/server'
import { changed, useWhenChange } from './whenChange'

function Field({ valor }: { valor: number }) {
  const [text, setText] = useState('vazio')
  useWhenChange([valor], () => setText(String(valor)))
  return <p>{text}</p>
}

describe('mudou', () => {
  test('the first time counts as a change', () => {
    expect(changed(null, [1])).toBe(true)
  })

  test('compares value by value, not the list', () => {
    expect(changed([1, 'a'], [1, 'a'])).toBe(false)
    expect(changed([1, 'a'], [1, 'b'])).toBe(true)
    expect(changed([1], [1, 2])).toBe(true)
    expect(changed([Number.NaN], [Number.NaN])).toBe(false)
  })
})

describe('useQuandoMuda', () => {
  test('adjusts state in the same render, without an effect', () => {
    expect(renderToString(<Field valor={7} />)).toContain('7')
  })
})
