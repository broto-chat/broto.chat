import { describe, expect, test } from 'bun:test'
import {
  firstExisting,
  performanceCandidates,
  ratchetCandidates,
  validateContract,
  validateMap,
} from './contract'
import {
  normalizeContract,
  normalizeMap,
  normalizePerformance,
  normalizeRatchet,
  normalizeRuleId,
  RULE_ID_ALIASES,
} from './contractLegacy'
import { validatePerformanceRatchet } from './performance'

const legacyContract = {
  versao: 1,
  portoes: [{ nome: 'testes', comando: 'bun test', segundos: 30 }],
  regras: [
    {
      id: 'cor-so-por-token',
      padrao: '#[0-9a-f]{6}',
      arquivos: ['src/*'],
      mensagem: 'Use token.',
      exemplos: { casa: ['#a1b2c3'], naoCasa: ['var(--x)'] },
    },
    {
      id: 'arquivo-grande',
      tipo: 'linhas',
      limite: 10,
      arquivos: ['src/*'],
      mensagem: 'Split it.',
      exemplos: { casa: [11], naoCasa: [10] },
    },
    {
      id: 'fora-da-estrutura',
      tipo: 'arquivo',
      padrao: '^x',
      arquivos: ['*'],
      mensagem: 'Move it.',
      exemplos: { casa: ['x.md'], naoCasa: ['docs/x.md'] },
    },
  ],
  catraca: 'ci/old.json',
  mapa: 'docs/mapa.json',
  desempenho: 'ci/perf.json',
  provas: {
    construir: 'bun run demo',
    iniciar: 'bun run serve',
    endereco: 'http://localhost:3000/{rota}',
    funcoes: ['home'],
    antesDeAbrir: 'x()',
  },
  confianca: { nivel: 2 },
  ambiente: { node: '22', preparar: [{ nome: 'jq', confere: 'jq -V', instala: 'apt install jq' }] },
}

const modern = {
  version: 1,
  gates: [{ name: 'testes', command: 'bun test', seconds: 30 }],
  rules: [
    {
      id: 'color-only-by-token',
      pattern: '#[0-9a-f]{6}',
      files: ['src/*'],
      message: 'Use token.',
      examples: { matches: ['#a1b2c3'], nonMatches: ['var(--x)'] },
    },
    {
      id: 'large-file',
      type: 'lines',
      limit: 10,
      files: ['src/*'],
      message: 'Split it.',
      examples: { matches: [11], nonMatches: [10] },
    },
    {
      id: 'outside-structure',
      type: 'file',
      pattern: '^x',
      files: ['*'],
      message: 'Move it.',
      examples: { matches: ['x.md'], nonMatches: ['docs/x.md'] },
    },
  ],
  ratchet: 'ci/old.json',
  map: 'docs/mapa.json',
  performance: 'ci/perf.json',
  proofs: {
    build: 'bun run demo',
    start: 'bun run serve',
    address: 'http://localhost:3000/{route}',
    functions: ['home'],
    beforeOpening: 'x()',
  },
  confidence: { level: 2 },
  environment: { node: '22', prepare: [{ name: 'jq', check: 'jq -V', install: 'apt install jq' }] },
}

describe('contract with the old Portuguese keys', () => {
  test('the normalizer turns every old key into the English one', () => {
    expect(normalizeContract(legacyContract)).toEqual(modern)
  })

  test('the English contract passes through unchanged', () => {
    expect(normalizeContract(modern)).toEqual(modern)
  })

  test('when both names are present, the English one wins', () => {
    const mixed = normalizeContract({
      versao: 2,
      version: 1,
      regras: [],
      rules: [],
      gates: [],
      portoes: [{}],
    })
    expect(mixed).toEqual({ version: 1, rules: [], gates: [] })
  })

  test('the validator reads both and returns the same contract', () => {
    const old = validateContract(legacyContract, { requireExamples: true })
    const now = validateContract(modern, { requireExamples: true })
    expect(old.ok).toBe(true)
    expect(now.ok).toBe(true)
    if (old.ok && now.ok) expect(old.contrato).toEqual(now.contrato)
  })

  test('an old broken contract is reported with the English names', () => {
    const v = validateContract({ versao: 2, portoes: [{ nome: '', comando: 'x' }], regras: [] })
    expect(v.ok ? [] : v.erros).toEqual(['version must be 1', 'gates[0]: missing name'])
  })

  test('things that are not objects are left for the validator to refuse', () => {
    expect(normalizeContract('x')).toBe('x')
    expect(normalizeContract(null)).toBe(null)
    expect(validateContract({ versao: 1, portoes: 'x' }).ok).toBe(false)
  })
})

describe('rule ids', () => {
  test('old ids map to English ones and unknown ids stay', () => {
    expect(normalizeRuleId('sem-any')).toBe('no-any')
    expect(normalizeRuleId('minha-regra')).toBe('minha-regra')
    expect(normalizeRuleId('__proto__')).toBe('__proto__')
    for (const id of Object.values(RULE_ID_ALIASES)) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
  })

  test('the ratchet keeps counting under the new id', () => {
    expect(
      normalizeRatchet({ 'sem-any': { 'a.ts': 2 }, 'minha-regra': { 'b.ts': 1 }, 'no-any': { 'c.ts': 3 } }),
    ).toEqual({ 'no-any': { 'a.ts': 2, 'c.ts': 3 }, 'minha-regra': { 'b.ts': 1 } })
  })
})

describe('files with the old names', () => {
  test('the new name is tried first, then the old one', () => {
    expect(ratchetCandidates(null)).toEqual(['broto.ratchet.json', 'broto.catraca.json'])
    expect(performanceCandidates(null)).toEqual(['broto.performance.json', 'broto.desempenho.json'])
    expect(ratchetCandidates({ ratchet: 'ci/x.json' })).toEqual(['ci/x.json'])
    expect(firstExisting(['a', 'b'], (p) => p === 'b')).toBe('b')
    expect(firstExisting(['a', 'b'], () => false)).toBe('a')
  })
})

describe('performance file with the old keys', () => {
  const old = {
    versao: 1,
    rodadas: 5,
    abertura: { rota: '/', pronta: { texto: 'Pronto' } },
    conversaLonga: { rota: '/c', campo: { rotulo: 'Mensagem' }, teclas: 40 },
    bundle: { construir: 'bun run build', pasta: 'dist' },
    medidas: {
      'abertura-ms': { referencia: 1000, folga: 0.3 },
      'digitacao-ms': { referencia: 14, folga: 0.3 },
      'memoria-js-bytes': { referencia: 1e7, folga: 0.1 },
      'bundle-bytes': { referencia: 1e6, folga: 0.02 },
      'bundle-gzip-bytes': { referencia: 3e5, folga: 0.02 },
    },
    ambientes: { ci: { aviso: true, medidas: { 'abertura-ms': { referencia: 2000, folga: 0.5 } } } },
  }

  test('is read and comes out with the English names', () => {
    const v = validatePerformanceRatchet(old)
    expect(v.ok).toBe(true)
    if (!v.ok) return
    expect(v.catraca.opening).toEqual({ route: '/', ready: { text: 'Pronto' } })
    expect(v.catraca.longConversation.field).toEqual({ label: 'Mensagem' })
    expect(v.catraca.measures['opening-ms']).toEqual({ reference: 1000, slack: 0.3 })
    expect(v.catraca.environments?.ci?.warning).toBe(true)
    expect(Object.keys(v.catraca.environments?.ci?.measures ?? {})).toEqual(['opening-ms'])
  })

  test('the normalizer leaves an English file as it is', () => {
    const once = normalizePerformance(old)
    expect(normalizePerformance(once)).toEqual(once)
  })
})

describe('function map with old targets', () => {
  test('targets are read in both spellings', () => {
    const map = {
      versao: 1,
      funcoes: [
        {
          id: 'a',
          nome: 'A',
          rota: '/a',
          oQue: 'x',
          pilotagem: {
            comoChegar: ['x'],
            passos: [
              { clicar: { papel: 'button', nome: 'Ok' } },
              { digitar: 'x', em: { rotulo: 'Campo' } },
              { esperar: { text: 'Pronto' } },
            ],
            efeito: { oQue: 'y', ver: [{ texto: 'Feito' }, { action: 'ok' }] },
          },
        },
      ],
    }
    expect(validateMap(map).ok).toBe(true)
    const n = normalizeMap(map) as {
      funcoes: { pilotagem: { passos: unknown[]; efeito: { ver: unknown[] } } }[]
    }
    expect(n.funcoes[0]?.pilotagem.passos[0]).toEqual({ clicar: { role: 'button', name: 'Ok' } })
    expect(n.funcoes[0]?.pilotagem.efeito.ver).toEqual([{ text: 'Feito' }, { action: 'ok' }])
  })
})
