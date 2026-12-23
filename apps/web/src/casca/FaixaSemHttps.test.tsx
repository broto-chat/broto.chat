import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Conta } from '../cliente/api'
import { COMANDO_HTTPS, CorpoFaixaSemHttps, mostraFaixaSemHttps } from './FaixaSemHttps'

const conta = (cargo: 'dono' | 'membro', semHttps?: boolean) =>
  ({ pessoa: null, workspaces: [{ id: 'w', cargo }], semHttps }) as unknown as Conta

describe('faixa sem HTTPS (#460)', () => {
  test('mostra para o dono quando o servidor avisa', () => {
    expect(mostraFaixaSemHttps(conta('dono', true), 'w')).toBe(true)
  })
  test('não mostra para quem não é dono, sem aviso ou em outro workspace', () => {
    expect(mostraFaixaSemHttps(conta('membro', true), 'w')).toBe(false)
    expect(mostraFaixaSemHttps(conta('dono'), 'w')).toBe(false)
    expect(mostraFaixaSemHttps(conta('dono', true), 'outro')).toBe(false)
    expect(mostraFaixaSemHttps(null, 'w')).toBe(false)
  })
  test('o texto e o comando', () => {
    const h = renderToStaticMarkup(<CorpoFaixaSemHttps copiado={false} copia={() => {}} />)
    expect(h).toContain('This server has no HTTPS.')
    expect(h).toContain('Passwords and conversations travel in the open on the network.')
    expect(h).toContain('--dominio')
    expect(h).toContain('role="status"')
    expect(COMANDO_HTTPS).toContain('instalar.sh')
  })
})
