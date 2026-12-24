import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Account } from '../cliente/api'
import { HTTPS_COMMAND, RangeBodyWithoutHttps, showRangeWithoutHttps } from './RangeWithoutHttps'

const account = (role: 'owner' | 'member', withoutHttps?: boolean) =>
  ({ pessoa: null, workspaces: [{ id: 'w', cargo: role }], semHttps: withoutHttps }) as unknown as Account

describe('no-HTTPS banner (#460)', () => {
  test('shows to the owner when the server warns', () => {
    expect(showRangeWithoutHttps(account('owner', true), 'w')).toBe(true)
  })
  test('does not show to non-owners, without a warning or in another workspace', () => {
    expect(showRangeWithoutHttps(account('member', true), 'w')).toBe(false)
    expect(showRangeWithoutHttps(account('owner'), 'w')).toBe(false)
    expect(showRangeWithoutHttps(account('owner', true), 'outro')).toBe(false)
    expect(showRangeWithoutHttps(null, 'w')).toBe(false)
  })
  test('the text and the command', () => {
    const h = renderToStaticMarkup(<RangeBodyWithoutHttps copiado={false} copia={() => {}} />)
    expect(h).toContain('This server has no HTTPS.')
    expect(h).toContain('Passwords and conversations travel in the open on the network.')
    expect(h).toContain('--dominio')
    expect(h).toContain('role="status"')
    expect(HTTPS_COMMAND).toContain('instalar.sh')
  })
})
