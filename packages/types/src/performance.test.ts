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
  versao: 1,
  rodadas: 5,
  abertura: { rota: '/', pronta: { papel: 'button', nome: 'Pede você' } },
  conversaLonga: { rota: '/c/cv-geral', campo: { rotulo: 'Mensagem para' }, teclas: 40 },
  bundle: { construir: 'bun run build', pasta: 'dist/assets' },
  medidas: {
    'abertura-ms': { referencia: 1000, folga: 0.35 },
    'digitacao-ms': { referencia: 14, folga: 0.3 },
    'memoria-js-bytes': { referencia: 14_000_000, folga: 0.15 },
    'bundle-bytes': { referencia: 1_500_000, folga: 0.02 },
    'bundle-gzip-bytes': { referencia: 440_000, folga: 0.02 },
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
      rodadas: 0,
      medidas: { 'abertura-ms': { referencia: -1, folga: 2 }, outra: {} },
    }
    const v = validatePerformanceRatchet(bad)
    expect(v.ok).toBe(false)
    const errors = v.ok ? [] : v.erros
    expect(errors).toContain('rodadas is an integer from 1 up')
    expect(errors).toContain('medidas.abertura-ms.referencia must be a positive number')
    expect(errors).toContain('medidas.abertura-ms.folga is a fraction from 0 to 1')
    expect(errors).toContain('medidas.digitacao-ms.referencia must be a positive number')
    expect(errors).toContain('medidas.outra: unknown measure')
    const withoutTarget = validatePerformanceRatchet({
      ...ratchet(),
      abertura: { rota: '/', pronta: { papel: 'botao' } },
    })
    expect(withoutTarget.ok ? [] : withoutTarget.erros.join('\n')).toContain('abertura.pronta.papel')
  })

  test('worsens only beyond the margin; what was not measured is left out', () => {
    const c = comparePerformance(ratchet(), {
      'abertura-ms': 1349,
      'digitacao-ms': 18.3,
      'bundle-bytes': 1_500_000,
    })
    expect(c.map((x) => [x.medida, x.piorou, x.melhorou])).toEqual([
      ['abertura-ms', false, false],
      ['digitacao-ms', true, false],
      ['bundle-bytes', false, false],
    ])
  })

  test('lowering records only what improved, rounded', () => {
    const fresh = lowerPerformance(ratchet(), {
      'abertura-ms': 950.456,
      'digitacao-ms': 15,
      'memoria-js-bytes': 13_500_000.7,
    })
    expect(fresh.medidas['abertura-ms']).toEqual({ referencia: 950.46, folga: 0.35 })
    expect(fresh.medidas['digitacao-ms'].referencia).toBe(14)
    expect(fresh.medidas['memoria-js-bytes'].referencia).toBe(13_500_001)
    expect(fresh.medidas['bundle-bytes'].referencia).toBe(1_500_000)
  })

  test('the environment swaps only the references it has and says whether it is a warning', () => {
    const c: PerformanceRatchet = {
      ...ratchet(),
      ambientes: { ci: { aviso: true, medidas: { 'abertura-ms': { referencia: 2000, folga: 0.5 } } } },
    }
    expect(validatePerformanceRatchet(c).ok).toBe(true)
    const { catraca: effective, aviso } = environmentRatchet(c, 'ci')
    expect(aviso).toBe(true)
    expect(effective.medidas['abertura-ms']).toEqual({ referencia: 2000, folga: 0.5 })
    expect(effective.medidas['bundle-bytes']).toEqual(c.medidas['bundle-bytes'])
    expect(environmentRatchet(c, undefined)).toEqual({ catraca: c, aviso: false })
    expect(() => environmentRatchet(c, 'outro')).toThrow('os que existem: ci')
  })

  test('a broken environment says what is missing', () => {
    const bad = validatePerformanceRatchet({
      ...ratchet(),
      ambientes: {
        CI: { aviso: 'sim', medidas: { 'abertura-ms': { referencia: 0, folga: 0.5 }, outra: {} } },
      },
    })
    expect(bad.ok ? [] : bad.erros).toEqual([
      'ambientes.CI: lowercase name, like ci',
      'ambientes.CI.aviso is true or false',
      'ambientes.CI.medidas.abertura-ms.referencia must be a positive number',
      'ambientes.CI.medidas.outra: unknown measure',
    ])
  })

  test('lowering in the environment records its reference and leaves the machine one', () => {
    const c: PerformanceRatchet = {
      ...ratchet(),
      ambientes: { ci: { medidas: { 'abertura-ms': { referencia: 2000, folga: 0.5 } } } },
    }
    const fresh = lowerInEnvironment(c, 'ci', { 'abertura-ms': 1800, 'bundle-bytes': 1_400_000 })
    expect(fresh.ambientes?.ci?.medidas['abertura-ms']).toEqual({ referencia: 1800, folga: 0.5 })
    expect(fresh.medidas['abertura-ms']).toEqual(c.medidas['abertura-ms'])
    expect(fresh.medidas['bundle-bytes'].referencia).toBe(1_400_000)
    expect(lowerInEnvironment(c, undefined, { 'abertura-ms': 900 }).medidas['abertura-ms'].referencia).toBe(
      900,
    )
  })
})
