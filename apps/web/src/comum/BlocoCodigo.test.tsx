import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { CodeBlockView, type CopyStatus } from './BlocoCodigo'
import { copyText } from './copyText'

const html = (status: CopyStatus) =>
  renderToStaticMarkup(<CodeBlockView language="ts" code="const a = 1" status={status} onCopy={() => {}} />)

describe('copying a code block', () => {
  test('hands the code to the clipboard', async () => {
    const written: string[] = []
    const clipboard = { writeText: async (text: string) => void written.push(text) }
    expect(await copyText('const a = 1', clipboard)).toBe(true)
    expect(written).toEqual(['const a = 1'])
  })
  test('reports failure when the browser refuses', async () => {
    const clipboard = { writeText: () => Promise.reject(new Error('NotAllowedError')) }
    expect(await copyText('const a = 1', clipboard)).toBe(false)
  })
  test('reports failure when there is no clipboard', async () => {
    expect(await copyText('const a = 1', null)).toBe(false)
  })
  test('the button says whether it copied', () => {
    expect(html('idle')).toContain('>Copy<')
    expect(html('copied')).toContain('>Copied<')
    expect(html('failed')).toContain('>Not copied<')
  })
})
