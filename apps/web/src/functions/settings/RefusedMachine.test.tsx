import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { LinePhase } from './computerReconnect'
import { OtherWorkspace, RefusedControls } from './RefusedMachine'

const nothing = () => {}
const controls = (phase: LinePhase, allowed = true) =>
  renderToStaticMarkup(
    <RefusedControls phase={phase} allowed={allowed} onReconnect={nothing} onForget={nothing} />,
  )
const locked = (html: string) => html.split('<button').filter((b) => b.includes('disabled')).length

describe('machine that lost access', () => {
  test('refused: label, reconnect and forget', () => {
    const h = controls('refused')
    expect(h).toContain('Needs reconnecting')
    expect(h).toContain('>Reconnect<')
    expect(h).toContain('>Forget<')
    expect(locked(h)).toBe(0)
  })
  test('reconnecting locks both buttons', () => {
    const h = controls('reconnecting')
    expect(h).toContain('Reconnecting…')
    expect(locked(h)).toBe(2)
  })
  test('after an error, offers to try again', () => {
    expect(controls('failed')).toContain('>Try again<')
  })
  test('without permission, only reconnect is locked', () => {
    expect(locked(controls('refused', false))).toBe(1)
  })
})

describe('another workspace', () => {
  const machine = {
    servidor: 'http://localhost:47821',
    workspaceId: 'w2',
    workspaceNome: 'Studio',
    maquinaId: 'mq2',
    ligada: true,
    conectada: false,
    recusada: true,
  }
  const line = (change: Partial<typeof machine>) =>
    renderToStaticMarkup(
      <OtherWorkspace machine={{ ...machine, ...change }} onToggle={nothing} onForget={nothing} />,
    )
  test('refused: says where to reconnect, without the switch', () => {
    const h = line({})
    expect(h).toContain('Open this workspace to reconnect the computer.')
    expect(h).toContain('Needs reconnecting')
    expect(h).toContain('>Forget<')
    expect(h).not.toContain('aria-pressed')
  })
  test('turned off by the person: no alert', () => {
    const h = line({ ligada: false })
    expect(h).not.toContain('Needs reconnecting')
    expect(h).toContain('aria-pressed="false"')
  })
})
