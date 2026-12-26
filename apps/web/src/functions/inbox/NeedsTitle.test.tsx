import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { NeedsTitle } from './NeedsTitle'

const screen = (total: number, inInbox: number) =>
  renderToStaticMarkup(<NeedsTitle total={total} inInbox={inInbox} openInbox={() => {}} />)

describe('needs from you on Home', () => {
  it('does not offer the Inbox when the company login is the only thing waiting', () => {
    expect(screen(1, 0)).not.toContain('Open the Inbox')
  })

  it('offers the Inbox when something is waiting there', () => {
    expect(screen(2, 1)).toContain('Open the Inbox')
  })
})
