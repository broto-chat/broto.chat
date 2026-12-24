import { describe, expect, test } from 'bun:test'
import '../common/i18n'
import { renderToString } from 'react-dom/server'
import { HealthCard, HealthLine, stateWorse } from './Health'

describe('LinhaSaude', () => {
  test.each([
    ['ok', 'All good'],
    ['atencao', 'Attention'],
    ['problema', 'Problem'],
  ] as const)('state %s has a spoken label and class', (state, text) => {
    const h = renderToString(<HealthLine titulo="Disk" estado={state} />)
    expect(h).toContain(`saude-${state}`)
    expect(h).toContain(`aria-label="${text}"`)
  })

  test('shows the action beside it and disables when busy', () => {
    const h = renderToString(
      <HealthLine
        titulo="Backup"
        estado="atencao"
        acao={{ rotulo: 'Back up now', aoClicar: () => {}, ocupado: true }}
      />,
    )
    expect(h).toContain('Back up now')
    expect(h).toContain('disabled')
    expect(h).toContain('aria-busy="true"')
  })
})

describe('CartaoSaude', () => {
  test('the worst state rules the summary', () => {
    expect(stateWorse(['ok', 'atencao', 'problema'])).toBe('problema')
    expect(stateWorse(['ok', 'atencao'])).toBe('atencao')
    expect(stateWorse([])).toBe('ok')
  })

  test('summarizes how many points need a look', () => {
    const h = renderToString(
      <HealthCard titulo="Server" estados={['ok', 'atencao', 'problema']}>
        <HealthLine titulo="A" estado="ok" />
      </HealthCard>,
    )
    expect(h).toContain('2 things to check')
    const ok = renderToString(
      <HealthCard titulo="Server" estados={['ok']}>
        {null}
      </HealthCard>,
    )
    expect(ok).toContain('All good')
  })
})
