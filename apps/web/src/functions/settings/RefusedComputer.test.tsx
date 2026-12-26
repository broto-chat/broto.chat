import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { RefusedComputer } from './RefusedComputer'

const render = (o: { busy?: boolean; failure?: string; allowed?: boolean } = {}) =>
  renderToStaticMarkup(
    <RefusedComputer
      workspace="Team"
      busy={o.busy ?? false}
      failure={o.failure ?? ''}
      allowed={o.allowed ?? true}
      onReconnect={() => {}}
      onForget={() => {}}
    />,
  )

describe('computer that lost access', () => {
  test('says why and offers to reconnect or forget', () => {
    const h = render()
    expect(h).toContain('Needs reconnecting')
    expect(h).toContain('This computer lost access to the workspace.')
    expect(h).toContain('>Reconnect<')
    expect(h).toContain('>Forget<')
    expect(h).not.toContain('disabled')
    expect(h).not.toContain('interruptor')
  })
  test('while reconnecting both buttons are locked', () => {
    const h = render({ busy: true })
    expect(h).toContain('Reconnecting…')
    expect(h.match(/disabled=""/g)).toHaveLength(2)
  })
  test('a failure gives the reason and offers to try again', () => {
    const h = render({ failure: 'Check the internet and try again.' })
    expect(h).toContain('Could not reconnect. Check the internet and try again.')
    expect(h).toContain('>Try again<')
  })
  test('without permission only forgetting works', () => {
    const h = render({ allowed: false })
    expect(h.match(/disabled=""/g)).toHaveLength(1)
  })
})
