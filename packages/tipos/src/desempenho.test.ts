import { describe, expect, test } from 'bun:test'
import {
  type CatracaDesempenho,
  catracaDoAmbiente,
  comparaDesempenho,
  desceDesempenho,
  desceNoAmbiente,
  mediana,
  validaCatracaDesempenho,
  variacao,
} from './desempenho'

const catraca = (): CatracaDesempenho => ({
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
    expect(mediana([3, 1, 2])).toBe(2)
    expect(mediana([4, 1, 3, 2])).toBe(2.5)
    expect(mediana([Number.NaN, 5])).toBe(5)
    expect(Number.isNaN(mediana([]))).toBe(true)
    expect(variacao([90, 100, 110])).toEqual({ min: 90, max: 110, espalhamento: 0.2 })
  })

  test('a valid ratchet passes and a broken one says what is missing', () => {
    expect(validaCatracaDesempenho(catraca()).ok).toBe(true)
    const ruim = {
      ...catraca(),
      rodadas: 0,
      medidas: { 'abertura-ms': { referencia: -1, folga: 2 }, outra: {} },
    }
    const v = validaCatracaDesempenho(ruim)
    expect(v.ok).toBe(false)
    const erros = v.ok ? [] : v.erros
    expect(erros).toContain('rodadas is an integer from 1 up')
    expect(erros).toContain('medidas.abertura-ms.referencia must be a positive number')
    expect(erros).toContain('medidas.abertura-ms.folga is a fraction from 0 to 1')
    expect(erros).toContain('medidas.digitacao-ms.referencia must be a positive number')
    expect(erros).toContain('medidas.outra: unknown measure')
    const semAlvo = validaCatracaDesempenho({
      ...catraca(),
      abertura: { rota: '/', pronta: { papel: 'botao' } },
    })
    expect(semAlvo.ok ? [] : semAlvo.erros.join('\n')).toContain('abertura.pronta.papel')
  })

  test('worsens only beyond the margin; what was not measured is left out', () => {
    const c = comparaDesempenho(catraca(), {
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
    const nova = desceDesempenho(catraca(), {
      'abertura-ms': 950.456,
      'digitacao-ms': 15,
      'memoria-js-bytes': 13_500_000.7,
    })
    expect(nova.medidas['abertura-ms']).toEqual({ referencia: 950.46, folga: 0.35 })
    expect(nova.medidas['digitacao-ms'].referencia).toBe(14)
    expect(nova.medidas['memoria-js-bytes'].referencia).toBe(13_500_001)
    expect(nova.medidas['bundle-bytes'].referencia).toBe(1_500_000)
  })

  test('the environment swaps only the references it has and says whether it is a warning', () => {
    const c: CatracaDesempenho = {
      ...catraca(),
      ambientes: { ci: { aviso: true, medidas: { 'abertura-ms': { referencia: 2000, folga: 0.5 } } } },
    }
    expect(validaCatracaDesempenho(c).ok).toBe(true)
    const { catraca: efetiva, aviso } = catracaDoAmbiente(c, 'ci')
    expect(aviso).toBe(true)
    expect(efetiva.medidas['abertura-ms']).toEqual({ referencia: 2000, folga: 0.5 })
    expect(efetiva.medidas['bundle-bytes']).toEqual(c.medidas['bundle-bytes'])
    expect(catracaDoAmbiente(c, undefined)).toEqual({ catraca: c, aviso: false })
    expect(() => catracaDoAmbiente(c, 'outro')).toThrow('os que existem: ci')
  })

  test('a broken environment says what is missing', () => {
    const ruim = validaCatracaDesempenho({
      ...catraca(),
      ambientes: {
        CI: { aviso: 'sim', medidas: { 'abertura-ms': { referencia: 0, folga: 0.5 }, outra: {} } },
      },
    })
    expect(ruim.ok ? [] : ruim.erros).toEqual([
      'ambientes.CI: lowercase name, like ci',
      'ambientes.CI.aviso is true or false',
      'ambientes.CI.medidas.abertura-ms.referencia must be a positive number',
      'ambientes.CI.medidas.outra: unknown measure',
    ])
  })

  test('lowering in the environment records its reference and leaves the machine one', () => {
    const c: CatracaDesempenho = {
      ...catraca(),
      ambientes: { ci: { medidas: { 'abertura-ms': { referencia: 2000, folga: 0.5 } } } },
    }
    const nova = desceNoAmbiente(c, 'ci', { 'abertura-ms': 1800, 'bundle-bytes': 1_400_000 })
    expect(nova.ambientes?.ci?.medidas['abertura-ms']).toEqual({ referencia: 1800, folga: 0.5 })
    expect(nova.medidas['abertura-ms']).toEqual(c.medidas['abertura-ms'])
    expect(nova.medidas['bundle-bytes'].referencia).toBe(1_400_000)
    expect(desceNoAmbiente(c, undefined, { 'abertura-ms': 900 }).medidas['abertura-ms'].referencia).toBe(900)
  })
})
