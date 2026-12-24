import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Account } from '../cliente/api'
import { COMANDO_HTTPS, CorpoFaixaSemHttps, mostraFaixaSemHttps } from './FaixaSemHttps'

const conta = (cargo: 'owner' | 'member', semHttps?: boolean) =>
  ({ pessoa: null, workspaces: [{ id: 'w', cargo }], semHttps }) as unknown as Account

describe('no-HTTPS banner (#460)', () => {
  test('shows to the owner when the server warns', () => {
    expect(mostraFaixaSemHttps(conta('owner', true), 'w')).toBe(true)
  })
  test('does not show to non-owners, without a warning or in another workspace', () => {
    expect(mostraFaixaSemHttps(conta('member', true), 'w')).toBe(false)
    expect(mostraFaixaSemHttps(conta('owner'), 'w')).toBe(false)
    expect(mostraFaixaSemHttps(conta('owner', true), 'outro')).toBe(false)
    expect(mostraFaixaSemHttps(null, 'w')).toBe(false)
  })
  test('the text and the command', () => {
    const h = renderToStaticMarkup(<CorpoFaixaSemHttps copiado={false} copia={() => {}} />)
    expect(h).toContain('This server has no HTTPS.')
    expect(h).toContain('Passwords and conversations travel in the open on the network.')
    expect(h).toContain('--dominio')
    expect(h).toContain('role="status"')
    expect(COMANDO_HTTPS).toContain('instalar.sh')
  })
})
