import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import {
  chaveDoValor,
  proxyDasAcoes,
  useAcoesNaJanela,
  useMandaParaOApp,
  useMudancasDoComputador,
  useRelataVoltaDaAtualizacao,
} from './ponte'

let mandados = 0
function Tela() {
  useMandaParaOApp(3, () => mandados++)
  useAcoesNaJanela('__teste', { abrir: () => {} })
  useMudancasDoComputador({ ouve: () => () => {} }, () => mandados++)
  useRelataVoltaDaAtualizacao(true, () => mandados++, [])
  return <p>ok</p>
}

describe('chaveDoValor', () => {
  test('same content, same key', () => {
    expect(chaveDoValor({ a: 1, b: [2] })).toBe(chaveDoValor({ a: 1, b: [2] }))
    expect(chaveDoValor({ a: 1 })).not.toBe(chaveDoValor({ a: 2 }))
    expect(chaveDoValor(undefined)).toBe('undefined')
  })
})

describe('proxyDasAcoes', () => {
  test('always calls the newest action', () => {
    let atual: Record<string, () => string> = { abrir: () => 'velha' }
    const p = proxyDasAcoes(() => atual, ['abrir'])
    atual = { abrir: () => 'nova' }
    expect((p.abrir as () => string)()).toBe('nova')
  })

  test('without actions, does not break', () => {
    const p = proxyDasAcoes(() => null, ['abrir'])
    expect((p.abrir as () => unknown)()).toBeUndefined()
  })
})

describe('bridge hooks', () => {
  test('nothing goes to the app during render', () => {
    expect(renderToString(<Tela />)).toContain('ok')
    expect(mandados).toBe(0)
  })
})
