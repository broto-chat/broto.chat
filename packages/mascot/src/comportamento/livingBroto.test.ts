import { expect, test } from 'bun:test'
import { BROTO_EXPRESSIONS, LIVING_STATES, mapGestures, stateExpression } from '@broto/types'
import { REACTIONS } from '../engine/reactions'

test('every gesture of the living Broto map exists in the mascot catalog', () => {
  const catalog = new Set(REACTIONS.map((r) => r.id))
  expect(mapGestures().filter((id) => !catalog.has(id))).toEqual([])
})

test('every expression of the living Broto map belongs to the mascot', () => {
  for (const state of LIVING_STATES)
    for (const pequena of [false, true])
      expect(BROTO_EXPRESSIONS as readonly string[]).toContain(stateExpression(state, { pequena }))
})
