import { describe, expect, test } from 'bun:test'
import { EXPRESSOES_BROTO } from './aparencia'
import {
  DORME_APOS_MS,
  ESTADOS_VIVO,
  estadoVivo,
  expressaoDoEstado,
  GESTO_DO_AVISO_NOTCH,
  GESTOS_VIVO,
  gestoDeEntrada,
  gestosDoMapa,
  interrompe,
  rotuloDoBroto,
  vence,
} from './brotoVivo'

describe('Broto vivo', () => {
  test('each of the six states has a gesture, a mascot expression and a label', () => {
    expect(ESTADOS_VIVO).toHaveLength(6)
    for (const e of ESTADOS_VIVO) {
      const g = GESTOS_VIVO[e]
      expect((EXPRESSOES_BROTO as readonly string[]).includes(g.expressao)).toBe(true)
      expect(g.rotulo.length).toBeGreaterThan(0)
    }
    expect(gestoDeEntrada('ocioso')).toBeNull()
  })

  test('priority: pedido > erro > trabalhando > terminou > ocioso > dormindo', () => {
    expect(vence(['dormindo', 'terminou', 'pedido'])).toBe('pedido')
    expect(vence(['trabalhando', 'erro'])).toBe('erro')
    expect(vence(['terminou', 'trabalhando'])).toBe('trabalhando')
    expect(vence(['dormindo', 'ocioso'])).toBe('ocioso')
    expect(vence([])).toBe('ocioso')
  })

  test('only the request interrupts the gesture that is playing', () => {
    expect(ESTADOS_VIVO.filter(interrompe)).toEqual(['pedido'])
  })

  test('the agent state becomes the living state', () => {
    expect(estadoVivo({ estado: 'esperando' })).toBe('pedido')
    expect(estadoVivo({ estado: 'trabalhando', pedeOk: true })).toBe('pedido')
    expect(estadoVivo({ estado: 'falhou' })).toBe('erro')
    expect(estadoVivo({ estado: 'pensando' })).toBe('trabalhando')
    expect(estadoVivo({ estado: 'respondeu' })).toBe('terminou')
    expect(estadoVivo({ estado: 'parado' })).toBe('ocioso')
    expect(estadoVivo({ estado: 'dormindo' })).toBe('dormindo')
  })

  test('sleeps after 10 minutes idle, and not before', () => {
    expect(estadoVivo({ estado: 'parado', paradoHaMs: DORME_APOS_MS - 1 })).toBe('ocioso')
    expect(estadoVivo({ estado: 'parado', paradoHaMs: DORME_APOS_MS })).toBe('dormindo')
    expect(estadoVivo({ estado: 'trabalhando', paradoHaMs: DORME_APOS_MS * 3 })).toBe('trabalhando')
  })

  test('small delivery nods; big one is proud', () => {
    expect(gestoDeEntrada('terminou')).toBe('orgulhoso')
    expect(gestoDeEntrada('terminou', { pequena: true })).toBe('concorda')
    expect(expressaoDoEstado('terminou', { pequena: true })).toBe('heureux')
    expect(gestoDeEntrada('erro', { pequena: true })).toBe('murcha')
  })

  test('the notch plays the same gesture as the app on request, delivery and failure', () => {
    expect(GESTO_DO_AVISO_NOTCH).toEqual({ pedido: 'percebe-alerta', entrega: 'orgulhoso', falha: 'murcha' })
  })

  test('label for whoever does not see the animation', () => {
    expect(rotuloDoBroto('Davi', 'pedido')).toBe('Davi, pede seu ok')
    expect(rotuloDoBroto('Lia', 'ocioso')).toBe('Lia, parado')
  })

  test('the gesture list of the map does not repeat', () => {
    const ids = gestosDoMapa()
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain('cochila')
  })
})
