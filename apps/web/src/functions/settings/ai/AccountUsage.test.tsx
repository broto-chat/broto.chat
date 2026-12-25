import { describe, expect, test } from 'bun:test'
import type { AiAccountWindowUsage } from '@broto/types'
import { renderToString } from 'react-dom/server'
import { AccountUsage } from './AccountUsage'

const window = (o: Partial<AiAccountWindowUsage> = {}): AiAccountWindowUsage => ({
  execucoes: 0,
  entrada: 0,
  saida: 0,
  percentual: null,
  voltaEm: null,
  ...o,
})

const render = (janela5h: AiAccountWindowUsage, semana: AiAccountWindowUsage) =>
  renderToString(<AccountUsage conta="Work" uso={{ contaId: 'c', janela5h, semana, agentes: [] }} />)

describe('AccountUsage', () => {
  test('shows each window as a bar and as text', () => {
    const h = render(window({ percentual: 46 }), window({ percentual: 25, execucoes: 3, entrada: 10 }))
    expect(h.match(/role="progressbar"/g)).toHaveLength(2)
    expect(h).toContain('46%')
    expect(h).toContain('3 runs')
  })

  test('names the bar and warns near and at the limit', () => {
    const h = render(window({ percentual: 81 }), window({ percentual: 100 }))
    expect(h).toContain('81% used · Near the limit')
    expect(h).toContain('100% used · Limit reached')
    expect(h).toContain('aria-label="5-hour usage of Work"')
    expect(h).not.toContain('0 runs')
  })

  test('puts the reset time on its own line and in the bar value', () => {
    const h = render(window({ percentual: 81, voltaEm: Date.now() + 3 * 86_400_000 }), window())
    expect(h).toContain('81% used · Near the limit</strong>')
    expect(h).toMatch(/barra-uso-texto">resets /)
    expect(h).toMatch(/aria-valuetext="81% used · Near the limit\. resets /)
  })

  test('says it is unavailable instead of showing zero', () => {
    const h = render(window(), window())
    expect(h.match(/Usage unavailable/g)).toHaveLength(2)
    expect(h).not.toContain('progressbar')
    expect(h).not.toContain('0%')
  })

  test('without a reported percent, keeps the measured runs and draws no bar', () => {
    const h = render(window(), window({ execucoes: 1, entrada: 4, saida: 1 }))
    expect(h).toContain('1 run · 5 tokens')
    expect(h).not.toContain('progressbar')
  })
})
