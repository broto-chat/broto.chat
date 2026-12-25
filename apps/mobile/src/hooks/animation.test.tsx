import { describe, expect, mock, test } from 'bun:test'
import { renderToString } from 'react-dom/server'

const steps: string[] = []

class Value {
  constructor(public v: number) {}
}

mock.module('react-native', () => ({
  Platform: { OS: 'ios' },
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  Animated: {
    Value: Value,
    timing: (_: Value, c: { toValue: number }) => `goes ${c.toValue}`,
    sequence: (xs: string[]) => xs.join(', '),
    loop: (s: string) => ({
      start: () => steps.push(`starts ${s}`),
      stop: () => steps.push('para'),
    }),
  },
}))
mock.module('react-native-reanimated', () => ({
  withSpring: (target: number) => `mola ${target}`,
  withTiming: (target: number) => `transition ${target}`,
}))

const { startPulse, useSpringUntil, usePulse, useTransitionUntil } = await import('./animation')

let used = 0
function Screen() {
  const value = { value: 0 }
  usePulse(0.5, 1, 700)
  useSpringUntil(value as never, 1, {})
  useTransitionUntil(value as never, 1, { duration: 10 })
  used = value.value
  return <p>ok</p>
}

describe('comecaPulso', () => {
  test('goes back and forth in a loop and stops on cleanup', () => {
    steps.length = 0
    const target = startPulse(new Value(0.5) as never, 0.5, 1, 700)
    expect(steps).toEqual(['starts goes 1, goes 0.5'])
    target()
    expect(steps.at(-1)).toBe('para')
  })
})

describe('animation hooks', () => {
  test('nada anima durante o render', () => {
    steps.length = 0
    expect(renderToString(<Screen />)).toContain('ok')
    expect(steps).toEqual([])
    expect(used).toBe(0)
  })
})
