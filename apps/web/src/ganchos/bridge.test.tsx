import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import {
  actionProxy,
  useComputerChanges,
  useReportUpdateRollback,
  useSendToApp,
  useWindowActions,
  valueKey,
} from './bridge'

let sent = 0
function Screen() {
  useSendToApp(3, () => sent++)
  useWindowActions('__teste', { abrir: () => {} })
  useComputerChanges({ ouve: () => () => {} }, () => sent++)
  useReportUpdateRollback(true, () => sent++, [])
  return <p>ok</p>
}

describe('chaveDoValor', () => {
  test('same content, same key', () => {
    expect(valueKey({ a: 1, b: [2] })).toBe(valueKey({ a: 1, b: [2] }))
    expect(valueKey({ a: 1 })).not.toBe(valueKey({ a: 2 }))
    expect(valueKey(undefined)).toBe('undefined')
  })
})

describe('proxyDasAcoes', () => {
  test('always calls the newest action', () => {
    let current: Record<string, () => string> = { abrir: () => 'velha' }
    const p = actionProxy(() => current, ['abrir'])
    current = { abrir: () => 'nova' }
    expect((p.abrir as () => string)()).toBe('nova')
  })

  test('without actions, does not break', () => {
    const p = actionProxy(() => null, ['abrir'])
    expect((p.abrir as () => unknown)()).toBeUndefined()
  })
})

describe('bridge hooks', () => {
  test('nothing goes to the app during render', () => {
    expect(renderToString(<Screen />)).toContain('ok')
    expect(sent).toBe(0)
  })
})
