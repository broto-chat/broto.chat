import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { RangeBodyWithoutConnection } from './RangeWithoutConnection'

describe('lost connection banner', () => {
  it('says what happened and offers to try again', () => {
    const h = renderToStaticMarkup(<RangeBodyWithoutConnection onAttempt={() => {}} />)
    expect(h).toContain('role="status"')
    expect(h).toContain('No connection to the server. What you type is kept here.')
    expect(h).toContain('Try again')
  })
})
