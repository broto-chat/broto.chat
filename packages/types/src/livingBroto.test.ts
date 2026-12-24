import { describe, expect, test } from 'bun:test'
import { BROTO_EXPRESSIONS } from './appearance'
import {
  SLEEP_AFTER_MS,
  LIVING_STATES,
  livingState,
  stateExpression,
  NOTCH_NOTICE_GESTURE,
  LIVING_GESTURES,
  LIVING_STATE_NAME,
  entryGesture,
  mapGestures,
  interrupts,
  brotoLabel,
  topState,
} from './livingBroto'

describe('Broto vivo', () => {
  test('each of the six states has a gesture, a mascot expression and a label', () => {
    expect(LIVING_STATES).toHaveLength(6)
    for (const e of LIVING_STATES) {
      const g = LIVING_GESTURES[e]
      expect((BROTO_EXPRESSIONS as readonly string[]).includes(g.expressao)).toBe(true)
      expect(LIVING_STATE_NAME[e].length).toBeGreaterThan(0)
    }
    expect(entryGesture('idle')).toBeNull()
  })

  test('priority: request > error > working > finished > idle > sleeping', () => {
    expect(topState(['sleeping', 'finished', 'request'])).toBe('request')
    expect(topState(['working', 'error'])).toBe('error')
    expect(topState(['finished', 'working'])).toBe('working')
    expect(topState(['sleeping', 'idle'])).toBe('idle')
    expect(topState([])).toBe('idle')
  })

  test('only the request interrupts the gesture that is playing', () => {
    expect(LIVING_STATES.filter(interrupts)).toEqual(['request'])
  })

  test('the agent state becomes the living state', () => {
    expect(livingState({ estado: 'waiting' })).toBe('request')
    expect(livingState({ estado: 'working', pedeOk: true })).toBe('request')
    expect(livingState({ estado: 'failed' })).toBe('error')
    expect(livingState({ estado: 'thinking' })).toBe('working')
    expect(livingState({ estado: 'replied' })).toBe('finished')
    expect(livingState({ estado: 'idle' })).toBe('idle')
    expect(livingState({ estado: 'sleeping' })).toBe('sleeping')
  })

  test('sleeps after 10 minutes idle, and not before', () => {
    expect(livingState({ estado: 'idle', paradoHaMs: SLEEP_AFTER_MS - 1 })).toBe('idle')
    expect(livingState({ estado: 'idle', paradoHaMs: SLEEP_AFTER_MS })).toBe('sleeping')
    expect(livingState({ estado: 'working', paradoHaMs: SLEEP_AFTER_MS * 3 })).toBe('working')
  })

  test('small delivery nods; big one is proud', () => {
    expect(entryGesture('finished')).toBe('orgulhoso')
    expect(entryGesture('finished', { pequena: true })).toBe('concorda')
    expect(stateExpression('finished', { pequena: true })).toBe('heureux')
    expect(entryGesture('error', { pequena: true })).toBe('murcha')
  })

  test('the notch plays the same gesture as the app on request, delivery and failure', () => {
    expect(NOTCH_NOTICE_GESTURE).toEqual({ pedido: 'percebe-alerta', entrega: 'orgulhoso', falha: 'murcha' })
  })

  test('label for whoever does not see the animation', () => {
    expect(brotoLabel('Davi', 'request')).toBe('Davi, needs your OK')
    expect(brotoLabel('Lia', 'idle')).toBe('Lia, idle')
  })

  test('the gesture list of the map does not repeat', () => {
    const ids = mapGestures()
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain('cochila')
  })
})
