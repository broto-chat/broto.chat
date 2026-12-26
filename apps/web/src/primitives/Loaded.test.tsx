import { describe, expect, test } from 'bun:test'
import '../common/i18n'
import { renderToString } from 'react-dom/server'
import { Loaded } from './Loaded'

const render = (work: { data?: string[]; failed: boolean }) =>
  renderToString(
    <Loaded work={{ ...work, retry: () => {} }}>
      {(items) => <p>{items.length ? items.join() : 'nothing here'}</p>}
    </Loaded>,
  )

describe('Loaded', () => {
  test('a failed load never shows the empty text', () => {
    const h = render({ failed: true })
    expect(h).toContain('role="alert"')
    expect(h).toContain('Try again')
    expect(h).not.toContain('nothing here')
  })

  test('shows loading while there is no answer yet', () => {
    const h = render({ failed: false })
    expect(h).toContain('aria-busy="true"')
    expect(h).not.toContain('nothing here')
  })

  test('the empty text is only for a real empty answer', () => {
    expect(render({ data: [], failed: false })).toContain('nothing here')
    expect(render({ data: ['key'], failed: false })).toContain('key')
  })
})
