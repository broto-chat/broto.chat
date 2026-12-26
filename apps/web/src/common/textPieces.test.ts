import { expect, test } from 'bun:test'
import { textPieces } from './TextBlock'

test('plain text stays in one piece', () => {
  expect(textPieces('One\n\nTwo\n- a\n- b')).toEqual([{ kind: 'prose', text: 'One\n\nTwo\n- a\n- b' }])
  expect(textPieces('  \n')).toEqual([])
})

test('code and tables leave the bubble and keep the order', () => {
  const code = '```bash\nls\n\n| not | table |\n```'
  const table = '| A | B |\n|---|---|\n| 1 | 2 |'
  expect(textPieces(`Before\n\n${code}\n${table}\n\nAfter`)).toEqual([
    { kind: 'prose', text: 'Before' },
    { kind: 'block', text: code },
    { kind: 'block', text: table },
    { kind: 'prose', text: 'After' },
  ])
})

test('code still being written counts as a block', () => {
  expect(textPieces('Look\n```ts\nconst a')).toEqual([
    { kind: 'prose', text: 'Look' },
    { kind: 'block', text: '```ts\nconst a' },
  ])
})
