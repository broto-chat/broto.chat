import { describe, expect, test } from 'bun:test'
import fc from 'fast-check'
import { escopoConversa, menorAcesso, podeAmpliar, podeReduzir, reducoesValidas } from './escopoConversa'
import { type Acesso, GRUPOS_FERRAMENTAS } from './ferramentas'

const ORDEM: Acesso[] = ['nenhum', 'ler', 'escrever']
const nivel = (a: Acesso) => ORDEM.indexOf(a)
const acesso = fc.constantFrom<Acesso>(...ORDEM)
const grupos = GRUPOS_FERRAMENTAS.map((g) => g.id)
const grupo = fc.constantFrom(...grupos)
const chave = fc.oneof(grupo, fc.constantFrom('__proto__', 'constructor', 'toString'), fc.string())
const lixo = fc.oneof(acesso, fc.string(), fc.integer(), fc.constant(null), fc.boolean())

const agente = fc.record({
  id: fc.constantFrom('seiva', 'lia'),
  acessos: fc.dictionary(grupo, acesso, { maxKeys: grupos.length }),
})
const principal = fc.constantFrom('seiva', 'lia', null)
const reducoes = fc.dictionary(grupo, acesso, { maxKeys: grupos.length })

describe('conversation scope fuzz', () => {
  test('the conversation never gives more than the agent has, and each group appears once', () => {
    fc.assert(
      fc.property(agente, principal, fc.option(reducoes, { nil: null }), (a, p, r) => {
        const e = escopoConversa(a, p, r)
        const itens = [...e.pode, ...e.naoPode]
        expect(itens.map((i) => i.grupo).sort()).toEqual([...grupos].sort())
        for (const i of itens) expect(nivel(i.acesso)).toBeLessThanOrEqual(nivel(i.doAgente))
        for (const i of e.pode) expect(i.acesso).not.toBe('nenhum')
        for (const i of e.naoPode) expect(i.acesso).toBe('nenhum')
        expect(e.restrito).toBe(r === null)
      }),
    )
  })

  test('reducing more in the conversation never increases any group access', () => {
    fc.assert(
      fc.property(agente, principal, reducoes, grupo, acesso, (a, p, r, g, novo) => {
        const antes = escopoConversa(a, p, r)
        const atual = Object.hasOwn(r, g) ? (r[g] as Acesso) : 'escrever'
        const depois = escopoConversa(a, p, { ...r, [g]: menorAcesso(atual, novo) })
        for (const i of [...depois.pode, ...depois.naoPode]) {
          const j = [...antes.pode, ...antes.naoPode].find((x) => x.grupo === i.grupo)
          expect(nivel(i.acesso)).toBeLessThanOrEqual(nivel(j?.acesso ?? 'nenhum'))
        }
      }),
    )
  })

  test('validReductions only keeps known groups, with valid access, and is idempotent', () => {
    fc.assert(
      fc.property(fc.dictionary(chave, lixo), (bruto) => {
        const r = reducoesValidas(bruto)
        for (const [g, x] of Object.entries(r)) {
          expect(grupos).toContain(g)
          expect(ORDEM).toContain(x)
        }
        expect(Object.getPrototypeOf(r)).toBe(Object.prototype)
        expect(reducoesValidas(r)).toEqual(r)
      }),
    )
  })

  test('widening and reducing are opposites and widening never goes past the agent', () => {
    fc.assert(
      fc.property(acesso, acesso, acesso, (atual, novo, doAgente) => {
        expect(podeReduzir(atual, novo)).toBe(nivel(novo) < nivel(atual))
        if (podeAmpliar(atual, novo, doAgente)) {
          expect(podeReduzir(novo, atual)).toBe(true)
          expect(nivel(novo)).toBeLessThanOrEqual(nivel(doAgente))
        }
        expect(menorAcesso(atual, novo)).toBe(menorAcesso(novo, atual))
        expect(nivel(menorAcesso(atual, novo))).toBe(Math.min(nivel(atual), nivel(novo)))
      }),
    )
  })
})
