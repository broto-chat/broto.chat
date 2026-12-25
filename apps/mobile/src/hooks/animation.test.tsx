import { describe, expect, mock, test } from 'bun:test'
import { renderToString } from 'react-dom/server'

const passos: string[] = []

class Valor {
  constructor(public v: number) {}
}

mock.module('react-native', () => ({
  Platform: { OS: 'ios' },
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  Animated: {
    Value: Valor,
    timing: (_: Valor, c: { toValue: number }) => `goes ${c.toValue}`,
    sequence: (xs: string[]) => xs.join(', '),
    loop: (s: string) => ({
      start: () => passos.push(`starts ${s}`),
      stop: () => passos.push('para'),
    }),
  },
}))
mock.module('react-native-reanimated', () => ({
  withSpring: (alvo: number) => `mola ${alvo}`,
  withTiming: (alvo: number) => `transition ${alvo}`,
}))

const { comecaPulso, useMolaAte, usePulso, useTransicaoAte } = await import('./animation')

let usado = 0
function Tela() {
  const valor = { value: 0 }
  usePulso(0.5, 1, 700)
  useMolaAte(valor as never, 1, {})
  useTransicaoAte(valor as never, 1, { duration: 10 })
  usado = valor.value
  return <p>ok</p>
}

describe('comecaPulso', () => {
  test('goes back and forth in a loop and stops on cleanup', () => {
    passos.length = 0
    const para = comecaPulso(new Valor(0.5) as never, 0.5, 1, 700)
    expect(passos).toEqual(['starts goes 1, goes 0.5'])
    para()
    expect(passos.at(-1)).toBe('para')
  })
})

describe('animation hooks', () => {
  test('nada anima durante o render', () => {
    passos.length = 0
    expect(renderToString(<Tela />)).toContain('ok')
    expect(passos).toEqual([])
    expect(usado).toBe(0)
  })
})
