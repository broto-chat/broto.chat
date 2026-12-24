import { expect, test } from 'bun:test'
import { themeAccent } from '@broto/tokens'
import { cssDoAcento } from './acentoWorkspace'

test('without a color there is no CSS; with a color, the three theme selectors', () => {
  expect(cssDoAcento(null)).toBe('')
  const css = cssDoAcento('#7c5cff')
  expect(css).toContain(`:root, [data-tema="escuro"] { --acento: ${themeAccent('#7c5cff', 'escuro').acento};`)
  expect(css).toContain(`[data-tema="claro"] { --acento: ${themeAccent('#7c5cff', 'claro').acento};`)
  expect(css).toContain(':root:not([data-tema])')
})
