import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { MachinePermissionCard } from './MachinePermission'

const card = (permissao: 'acessibilidade' | 'tela') =>
  renderToStaticMarkup(
    <MachinePermissionCard
      request={{ permissao, agenteId: 'a1', comando: 'mouse clicar' }}
      liberar={() => {}}
      onCheck={async () => true}
      onClose={() => {}}
    />,
  )

describe('machine permission dialog', () => {
  test('names the permission, why it is needed and the command that asked', () => {
    const h = card('acessibilidade')
    expect(h).toContain('broto.chat needs Accessibility')
    expect(h).toContain('click and type in apps on this Mac')
    expect(h).toContain('Requested by an agent')
    expect(h).toContain('<code>mouse clicar</code>')
  })

  test('offers how to allow, not now and I already allowed', () => {
    const h = card('acessibilidade')
    expect(h).toContain('How to allow')
    expect(h).toContain('Not now')
    expect(h).toContain('I already allowed')
  })

  test('screen recording has its own title and reason', () => {
    const h = card('tela')
    expect(h).toContain('broto.chat needs Screen Recording')
    expect(h).toContain('see the screen of this Mac')
  })
})
