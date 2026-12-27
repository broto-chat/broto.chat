import { describe, expect, test } from 'bun:test'
import {
  comparePerformance,
  environmentRatchet,
  lowerInEnvironment,
  lowerPerformance,
  median,
  type PerformanceRatchet,
  validatePerformanceRatchet,
  variation,
} from './performance'

const ratchet = (): PerformanceRatchet => ({
  version: 1,
  rounds: 5,
  opening: { route: '/', ready: { role: 'button', name: 'Pede você' } },
  longConversation: { route: '/c/cv-geral', field: { label: 'Mensagem para' }, keys: 40 },
  bundle: { build: 'bun run build', folder: 'dist/assets' },
  measures: {
    'opening-ms': { reference: 1000, slack: 0.35 },
    'typing-ms': { reference: 14, slack: 0.3 },
    'js-memory-bytes': { reference: 14_000_000, slack: 0.15 },
    'bundle-bytes': { reference: 1_500_000, slack: 0.02 },
    'bundle-gzip-bytes': { reference: 440_000, slack: 0.02 },
  },
})

describe('performance', () => {
  test('median and variation ignore what is not a number', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 3, 2])).toBe(2.5)
    expect(median([Number.NaN, 5])).toBe(5)
    expect(Number.isNaN(median([]))).toBe(true)
    expect(variation([90, 100, 110])).toEqual({ min: 90, max: 110, espalhamento: 0.2 })
  })

  test('a valid ratchet passes and a broken one says what is missing', () => {
    expect(validatePerformanceRatchet(ratchet()).ok).toBe(true)
    const bad = {
      ...ratchet(),
      rounds: 0,
      measures: { 'opening-ms': { reference: -1, slack: 2 }, outra: {} },
    }
    const v = validatePerformanceRatchet(bad)
    expect(v.ok).toBe(false)
    const errors = v.ok ? [] : v.erros
    expect(errors).toContain('rounds is an integer from 1 up')
    expect(errors).toContain('measures.opening-ms.reference must be a positive number')
    expect(errors).toContain('measures.opening-ms.slack is a fraction from 0 to 1')
    expect(errors).toContain('measures.typing-ms.reference must be a positive number')
    expect(errors).toContain('measures.outra: unknown measure')
    const withoutTarget = validatePerformanceRatchet({
      ...ratchet(),
      opening: { route: '/', ready: { role: 'botao' } },
    })
    expect(withoutTarget.ok ? [] : withoutTarget.erros.join('\n')).toContain('opening.ready.role')
  })

  test('worsens only beyond the margin; what was not measured is left out', () => {
    const c = comparePerformance(ratchet(), {
      'opening-ms': 1349,
      'typing-ms': 18.3,
      'bundle-bytes': 1_500_000,
    })
    expect(c.map((x) => [x.medida, x.piorou, x.melhorou])).toEqual([
      ['opening-ms', false, false],
      ['typing-ms', true, false],
      ['bundle-bytes', false, false],
    ])
  })

  test('lowering records only what improved, rounded', () => {
    const fresh = lowerPerformance(ratchet(), {
      'opening-ms': 950.456,
      'typing-ms': 15,
      'js-memory-bytes': 13_500_000.7,
    })
    expect(fresh.measures['opening-ms']).toEqual({ reference: 950.46, slack: 0.35 })
    expect(fresh.measures['typing-ms'].reference).toBe(14)
    expect(fresh.measures['js-memory-bytes'].reference).toBe(13_500_001)
    expect(fresh.measures['bundle-bytes'].reference).toBe(1_500_000)
  })

  test('the environment swaps only the references it has and says whether it is a warning', () => {
    const c: PerformanceRatchet = {
      ...ratchet(),
      environments: { ci: { warning: true, measures: { 'opening-ms': { reference: 2000, slack: 0.5 } } } },
    }
    expect(validatePerformanceRatchet(c).ok).toBe(true)
    const { catraca: effective, aviso } = environmentRatchet(c, 'ci')
    expect(aviso).toBe(true)
    expect(effective.measures['opening-ms']).toEqual({ reference: 2000, slack: 0.5 })
    expect(effective.measures['bundle-bytes']).toEqual(c.measures['bundle-bytes'])
    expect(environmentRatchet(c, undefined)).toEqual({ catraca: c, aviso: false })
    expect(() => environmentRatchet(c, 'outro')).toThrow('the ones that exist: ci')
  })

  test('a broken environment says what is missing', () => {
    const bad = validatePerformanceRatchet({
      ...ratchet(),
      environments: {
        CI: { warning: 'sim', measures: { 'opening-ms': { reference: 0, slack: 0.5 }, outra: {} } },
      },
    })
    expect(bad.ok ? [] : bad.erros).toEqual([
      'environments.CI: lowercase name, like ci',
      'environments.CI.warning is true or false',
      'environments.CI.measures.opening-ms.reference must be a positive number',
      'environments.CI.measures.outra: unknown measure',
    ])
  })

  test('lowering in the environment records its reference and leaves the machine one', () => {
    const c: PerformanceRatchet = {
      ...ratchet(),
      environments: { ci: { measures: { 'opening-ms': { reference: 2000, slack: 0.5 } } } },
    }
    const fresh = lowerInEnvironment(c, 'ci', { 'opening-ms': 1800, 'bundle-bytes': 1_400_000 })
    expect(fresh.environments?.ci?.measures['opening-ms']).toEqual({ reference: 1800, slack: 0.5 })
    expect(fresh.measures['opening-ms']).toEqual(c.measures['opening-ms'])
    expect(fresh.measures['bundle-bytes'].reference).toBe(1_400_000)
    expect(lowerInEnvironment(c, undefined, { 'opening-ms': 900 }).measures['opening-ms'].reference).toBe(900)
  })
})
