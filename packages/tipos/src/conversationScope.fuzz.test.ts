import { describe, expect, test } from 'bun:test'
import fc from 'fast-check'
import { canExpand, canReduce, conversationScope, smallerAccess, validReductions } from './conversationScope'
import { type Access, TOOL_GROUPS } from './tools'

const ORDER: Access[] = ['nenhum', 'ler', 'escrever']
const level = (a: Access) => ORDER.indexOf(a)
const access = fc.constantFrom<Access>(...ORDER)
const groups = TOOL_GROUPS.map((g) => g.id)
const group = fc.constantFrom(...groups)
const key = fc.oneof(group, fc.constantFrom('__proto__', 'constructor', 'toString'), fc.string())
const trash = fc.oneof(access, fc.string(), fc.integer(), fc.constant(null), fc.boolean())

const agent = fc.record({
  id: fc.constantFrom('seiva', 'lia'),
  acessos: fc.dictionary(group, access, { maxKeys: groups.length }),
})
const main = fc.constantFrom('seiva', 'lia', null)
const reductions = fc.dictionary(group, access, { maxKeys: groups.length })

describe('conversation scope fuzz', () => {
  test('the conversation never gives more than the agent has, and each group appears once', () => {
    fc.assert(
      fc.property(agent, main, fc.option(reductions, { nil: null }), (a, p, r) => {
        const e = conversationScope(a, p, r)
        const items = [...e.pode, ...e.naoPode]
        expect(items.map((i) => i.grupo).sort()).toEqual([...groups].sort())
        for (const i of items) expect(level(i.acesso)).toBeLessThanOrEqual(level(i.doAgente))
        for (const i of e.pode) expect(i.acesso).not.toBe('nenhum')
        for (const i of e.naoPode) expect(i.acesso).toBe('nenhum')
        expect(e.restrito).toBe(r === null)
      }),
    )
  })

  test('reducing more in the conversation never increases any group access', () => {
    fc.assert(
      fc.property(agent, main, reductions, group, access, (a, p, r, g, fresh) => {
        const before = conversationScope(a, p, r)
        const current = Object.hasOwn(r, g) ? (r[g] as Access) : 'escrever'
        const after = conversationScope(a, p, { ...r, [g]: smallerAccess(current, fresh) })
        for (const i of [...after.pode, ...after.naoPode]) {
          const j = [...before.pode, ...before.naoPode].find((x) => x.grupo === i.grupo)
          expect(level(i.acesso)).toBeLessThanOrEqual(level(j?.acesso ?? 'nenhum'))
        }
      }),
    )
  })

  test('validReductions only keeps known groups, with valid access, and is idempotent', () => {
    fc.assert(
      fc.property(fc.dictionary(key, trash), (raw) => {
        const r = validReductions(raw)
        for (const [g, x] of Object.entries(r)) {
          expect(groups).toContain(g)
          expect(ORDER).toContain(x)
        }
        expect(Object.getPrototypeOf(r)).toBe(Object.prototype)
        expect(validReductions(r)).toEqual(r)
      }),
    )
  })

  test('widening and reducing are opposites and widening never goes past the agent', () => {
    fc.assert(
      fc.property(access, access, access, (current, fresh, ofAgent) => {
        expect(canReduce(current, fresh)).toBe(level(fresh) < level(current))
        if (canExpand(current, fresh, ofAgent)) {
          expect(canReduce(fresh, current)).toBe(true)
          expect(level(fresh)).toBeLessThanOrEqual(level(ofAgent))
        }
        expect(smallerAccess(current, fresh)).toBe(smallerAccess(fresh, current))
        expect(level(smallerAccess(current, fresh))).toBe(Math.min(level(current), level(fresh)))
      }),
    )
  })
})
