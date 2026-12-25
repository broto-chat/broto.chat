import { expect, test } from 'bun:test'
import { noteText } from './release-notes'

test('becomes a list, with or without the tag v', () => {
  const text = noteText('v0.2.36')
  expect(text.startsWith("## What's new\n\n- ")).toBe(true)
  expect(text).toBe(noteText('0.2.36'))
})

test('a version with no notes gives empty', () => {
  expect(noteText('v9.9.9')).toBe('')
})
