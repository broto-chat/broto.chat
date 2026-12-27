import { describe, expect, test } from 'bun:test'
import {
  type ContractRule,
  compareRatchet,
  confidenceFile,
  contractWithRule,
  countFindings,
  initialRatchet,
  type LineRule,
  lowerRatchet,
  outputFindings,
  PROOF_END_MARK,
  PROOF_ERROR_MARK,
  proofFailures,
  quotes,
  type Ratchet,
  ratchetTotal,
  readiness,
  requiredExamples,
  ruleCommand,
  ruleReport,
  ruleRequest,
  validateContract,
} from './contract'

const color: ContractRule = {
  id: 'color-only-by-token',
  pattern: '#[0-9a-fA-F]{6}',
  files: ['src/*.tsx', ':!src/tokens/*'],
  message: 'Use a color token.',
}
const md: ContractRule = {
  id: 'markdown-fora',
  pattern: '\\.md$',
  files: ['*'],
  message: 'Markdown only in docs/.',
  type: 'file',
}

describe('validateContract', () => {
  test('accepts the minimum', () => {
    const r = validateContract({
      version: 1,
      gates: [{ name: 'teste', command: 'bun test' }],
      rules: [color],
    })
    expect(r.ok).toBe(true)
  })

  test('points out each problem', () => {
    const r = validateContract({
      version: 2,
      gates: [
        { name: 'a', command: '' },
        { name: 'a', command: 'x' },
      ],
      rules: [{ id: 'Sem Hifen', pattern: '(', files: [], message: '' }],
      confidence: { level: 7 },
    })
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.erros).toContain('version must be 1')
    expect(r.erros.some((e) => e.includes('duplicate name'))).toBe(true)
    expect(r.erros.some((e) => e.includes('invalid pattern'))).toBe(true)
    expect(r.erros.some((e) => e.includes('files'))).toBe(true)
    expect(r.erros.some((e) => e.includes('how to fix it'))).toBe(true)
    expect(r.erros).toContain('confidence.level goes from 0 to 3')
  })

  test('the address of the proofs is the machine itself or a file of the repository', () => {
    const using = (address: string) =>
      validateContract({ version: 1, gates: [], rules: [], proofs: { address } })
    for (const good of [
      'http://localhost:3000{route}',
      'https://127.0.0.1:8443{route}',
      'http://[::1]:5173{route}',
      'apps/web/dist-demo/demo.html#{route}',
    ])
      expect(using(good).ok).toBe(true)
    for (const bad of [
      'https://app.exemplo.com{route}',
      'http://localhost.exemplo.com{route}',
      'http://user:senha@localhost{route}',
      'file:///etc/passwd',
      'javascript:alert(1)',
      '/etc/passwd',
      '../fora/index.html#{route}',
      'web/../../fora.html',
      'web/index html',
      'web/index\u0000.html',
      'http://localhost\u0007:3000{route}',
      'C:/fora/index.html',
      '\\\\servidor\\fora.html',
    ])
      expect(using(bad).ok).toBe(false)
  })

  test('refuses what is not an object', () => {
    expect(validateContract([]).ok).toBe(false)
    expect(validateContract(null).ok).toBe(false)
  })
})

describe('command and output', () => {
  test('the command does not let the pattern escape the quotes', () => {
    expect(quotes("a'b")).toBe(`'a'\\''b'`)
    expect(quotes('$(rm -rf ~) `x` \\')).toBe("'$(rm -rf ~) `x` \\'")
    expect(ruleCommand(color)).toBe(
      `LC_ALL=C.UTF-8 'git' 'grep' '--untracked' '-nIE' '-e' '#[0-9a-fA-F]{6}' '--' 'src/*.tsx' ':!src/tokens/*'`,
    )
  })

  test('reads file, line and snippet, including a colon in the snippet', () => {
    const a = outputFindings(color, 'src/a.tsx:3:  color: #ffffff\nsrc/b.tsx:10:x: "#000000"\n')
    expect(a).toEqual([
      { regra: 'color-only-by-token', arquivo: 'src/a.tsx', linha: 3, trecho: 'color: #ffffff' },
      { regra: 'color-only-by-token', arquivo: 'src/b.tsx', linha: 10, trecho: 'x: "#000000"' },
    ])
  })

  test('a file rule checks the path', () => {
    expect(outputFindings(md, 'docs/a.md\nsrc/x.ts\nNOTAS.md\n').map((x) => x.arquivo)).toEqual([
      'docs/a.md',
      'NOTAS.md',
    ])
  })

  test('empty output is zero findings', () => {
    expect(outputFindings(color, '')).toEqual([])
  })
})

describe('examples that prove the rule', () => {
  const withExamples = {
    ...color,
    examples: { matches: ['color: #ffffff'], nonMatches: ['color: var(--x)'] },
  }

  test('on clients, they become mandatory after the deadline, on Brasilia time', () => {
    expect(requiredExamples(Date.parse('2027-03-31T23:59:00-03:00'))).toBe(false)
    expect(requiredExamples(Date.parse('2027-04-01T00:00:00-03:00'))).toBe(true)
  })

  test('they are optional by default and mandatory when the project requires it', () => {
    expect(validateContract({ version: 1, gates: [], rules: [color] }).ok).toBe(true)
    const required = validateContract({ version: 1, gates: [], rules: [color] }, { requireExamples: true })
    expect(required.ok).toBe(false)
    if (!required.ok) expect(required.erros[0]).toContain('missing the examples')
    expect(
      validateContract({ version: 1, gates: [], rules: [withExamples] }, { requireExamples: true }).ok,
    ).toBe(true)
  })

  test('they flag an empty example, a multi-line one or a path that leaves the folder', () => {
    const errors = (rule: object) => {
      const v = validateContract({ version: 1, gates: [], rules: [rule] })
      return v.ok ? [] : v.erros
    }
    expect(errors({ ...color, examples: { matches: [], nonMatches: ['x'] } })).toEqual([
      'rules[0]: examples.matches needs at least one example',
    ])
    expect(errors({ ...color, examples: { matches: ['a\nb'], nonMatches: ['x'] } })[0]).toContain('one-line')
    expect(errors({ ...color, examples: ['x'] })[0]).toContain('matches and nonMatches')
    expect(errors({ ...md, examples: { matches: ['../fora.md'], nonMatches: ['/raiz.md'] } })).toHaveLength(2)
    expect(errors({ ...md, examples: { matches: ['a.md'], nonMatches: ['a.md'] } })[0]).toContain('repeats')
  })

  test('the proof reads what git caught and says which example misbehaves', () => {
    const end = `\n${PROOF_END_MARK}\n`
    expect(proofFailures(withExamples, `casa/0:1:color: #ffffff${end}`)).toEqual([])
    expect(proofFailures(withExamples, end)).toEqual([
      'rule color-only-by-token: the example "color: #ffffff" should be caught and is not',
    ])
    expect(proofFailures(withExamples, `casa/0:1:x\nnao-casa/0:1:y${end}`)).toEqual([
      'rule color-only-by-token: the example "color: var(--x)" should not be caught and is',
    ])
    expect(proofFailures(withExamples, `${PROOF_ERROR_MARK} 128 fatal: x${end}`)[0]).toContain(
      'git rejected the pattern',
    )
    expect(proofFailures(withExamples, '')[0]).toContain('did not run')
  })
})

describe('file size rule', () => {
  const large: LineRule = {
    id: 'large-file',
    type: 'lines',
    limit: 800,
    files: ['src/*.ts'],
    message: 'Quebre o arquivo.',
    examples: { matches: [801], nonMatches: [800] },
  }

  test('needs a limit, not a pattern, and the examples are line numbers', () => {
    const errors = (rule: object) => {
      const v = validateContract({ version: 1, gates: [], rules: [rule] }, { requireExamples: true })
      return v.ok ? [] : v.erros
    }
    expect(errors(large)).toEqual([])
    expect(errors({ ...large, limit: 0 })).toEqual(['rules[0]: limit must be a whole number of lines'])
    expect(errors({ ...large, examples: { matches: ['801'], nonMatches: [0] } })).toHaveLength(2)
    expect(errors({ ...large, type: 'tamanho' })[0]).toContain('"lines"')
  })

  test('counts lines through git and only finds the file above the limit, with the lines as occurrences', () => {
    expect(ruleCommand(large)).toBe(`LC_ALL=C.UTF-8 'git' 'grep' '--untracked' '-cI' '-e' '' '--' 'src/*.ts'`)
    const findings = outputFindings(large, 'src/a.ts:801\nsrc/b.ts:800\nsrc/c:d.ts:1200\n')
    expect(findings.map((a) => [a.arquivo, a.ocorrencias, a.trecho])).toEqual([
      ['src/a.ts', 801, '801 lines (limit 800)'],
      ['src/c:d.ts', 1200, '1200 lines (limit 800)'],
    ])
    expect(countFindings([large], findings)).toEqual({
      'large-file': { 'src/a.ts': 801, 'src/c:d.ts': 1200 },
    })
  })

  test('a large file that grows gets worse; one that shrinks asks to lower the ratchet', () => {
    const saved: Ratchet = { 'large-file': { 'src/a.ts': 900 } }
    const account = (n: number) => countFindings([large], outputFindings(large, `src/a.ts:${n}`))
    expect(compareRatchet(saved, account(901)).piorou).toHaveLength(1)
    expect(compareRatchet(saved, account(850)).melhorou).toHaveLength(1)
    expect(lowerRatchet(saved, account(700), [large])).toEqual({ 'large-file': {} })
  })
})

describe('ratchet', () => {
  const findings = outputFindings(color, 'src/a.tsx:1:#ffffff\nsrc/a.tsx:2:#000000\nsrc/b.tsx:1:#111111')

  test('counts per file and lists the rule with no occurrence', () => {
    expect(countFindings([color, md], findings)).toEqual({
      'color-only-by-token': { 'src/a.tsx': 2, 'src/b.tsx': 1 },
      'markdown-fora': {},
    })
  })

  test('a new file with an occurrence gets worse; a file that lost one gets better', () => {
    const saved: Ratchet = { 'color-only-by-token': { 'src/a.tsx': 3 } }
    const c = compareRatchet(saved, countFindings([color], findings))
    expect(c.piorou).toEqual([{ regra: 'color-only-by-token', arquivo: 'src/b.tsx', antes: 0, agora: 1 }])
    expect(c.melhorou).toEqual([{ regra: 'color-only-by-token', arquivo: 'src/a.tsx', antes: 3, agora: 2 }])
  })

  test('the report says where and how to fix', () => {
    const c = compareRatchet({}, countFindings([color], findings))
    const r = ruleReport([color], c, findings)
    expect(r).toContain('Rule color-only-by-token: Use a color token.')
    expect(r).toContain('src/b.tsx: 1 new')
    expect(r).toContain('line 1: #111111')
    expect(ruleReport([color], { piorou: [], melhorou: [] }, findings)).toBe('')
  })

  test('lowering never raises and drops a rule that left', () => {
    const saved: Ratchet = { 'color-only-by-token': { 'src/a.tsx': 1, 'src/c.tsx': 4 }, velha: { 'x.ts': 2 } }
    const current = countFindings([color], findings)
    expect(lowerRatchet(saved, current, [color])).toEqual({ 'color-only-by-token': { 'src/a.tsx': 1 } })
  })

  test('property: after lowering, comparing reports no worsening or improvement on a stored file', () => {
    let s = 42
    const random = (n: number) => {
      s = (s * 1103515245 + 12345) % 2 ** 31
      return s % n
    }
    for (let round = 0; round < 200; round++) {
      const saved: Ratchet = { r: {} }
      const current: Ratchet = { r: {} }
      for (let i = 0; i < 6; i++) {
        const file = `f${random(8)}`
        if (random(2)) (saved.r as Record<string, number>)[file] = 1 + random(5)
        if (random(2)) (current.r as Record<string, number>)[file] = 1 + random(5)
      }
      const rule = { ...color, id: 'r' }
      const fresh = lowerRatchet(saved, current, [rule])
      expect(ratchetTotal(fresh)).toBeLessThanOrEqual(ratchetTotal(saved))
      for (const [file, n] of Object.entries(fresh.r ?? {})) {
        expect(n).toBeLessThanOrEqual(saved.r?.[file] ?? 0)
        expect(n).toBeLessThanOrEqual(current.r?.[file] ?? 0)
      }
      expect(compareRatchet(initialRatchet(current), current)).toEqual({ piorou: [], melhorou: [] })
    }
  })
})

describe('a fix becomes a rule', () => {
  test('the request cites the fix and says what to do', () => {
    const t = ruleRequest('do not use setTimeout with 0\nplease')
    expect(t).toContain('add_rule')
    expect(t).toContain('> do not use setTimeout with 0\n> please')
  })

  test('withRule creates the contract or replaces the rule with the same id', () => {
    expect(contractWithRule(null, color)).toEqual({ version: 1, gates: [], rules: [color] })
    const other = { ...color, message: 'nova' }
    expect(contractWithRule({ version: 1, gates: [], rules: [color, md] }, other).rules).toEqual([md, other])
  })
})

describe('readiness to merge on its own', () => {
  const contract = { version: 1 as const, gates: [{ name: 't', command: 'true' }], rules: [] }
  const healthy = { entregas: 40, reversoes: 0, verificacoes: [true, true, true, true, true, false] }

  test('level 0 and 1: the person merges', () => {
    expect(readiness(0, contract, healthy, true).pode).toBe(false)
    expect(readiness(1, contract, healthy, true).motivos[0]).toContain('level 1')
  })

  test('level 2 asks for proof; level 3 does not', () => {
    expect(readiness(2, contract, healthy, false).motivos).toEqual([
      'level 2 requires a proof attached to the task (attach_proof)',
    ])
    expect(readiness(2, contract, healthy, true).pode).toBe(true)
    expect(readiness(3, contract, healthy, false).pode).toBe(true)
  })

  test('a loop that has not proven itself is not automated', () => {
    const r = readiness(
      3,
      { ...contract, gates: [] },
      { entregas: 4, reversoes: 0, verificacoes: [true] },
      true,
    )
    expect(r.pode).toBe(false)
    expect(r.motivos).toEqual([
      'the contract has no gates',
      'only 4 deliveries in the last 30 days; the loop needs 10 to prove itself',
      'only 1 contract checks recorded; it needs 5',
    ])
    expect(readiness(3, contract, { ...healthy, reversoes: 2 }, true).motivos[0]).toContain(
      '2 of 40 deliveries',
    )
    expect(
      readiness(3, contract, { ...healthy, verificacoes: [true, false, false, false, true] }, true)
        .motivos[0],
    ).toContain('80%')
  })
})

describe('trustedFile', () => {
  test('contract, ratchet, map, proofs and CI are trusted', () => {
    for (const a of [
      'broto.json',
      './broto.catraca.json',
      'docs/mapa-de-funcoes.json',
      '.github/workflows/ci.yml',
      'provas/x.json',
      'broto.desempenho.json',
      'docs/provas/a.png',
      'scripts/proof.ts',
      'scripts/verify.ts',
    ])
      expect(confidenceFile(a)).toBe(true)
    expect(confidenceFile('mapas/outro.json', { map: 'mapas/outro.json' })).toBe(true)
    expect(confidenceFile('ci/catraca.json', { ratchet: 'ci/catraca.json' })).toBe(true)
    expect(confidenceFile('perf/d.json', { performance: 'perf/d.json' })).toBe(true)
    expect(confidenceFile('src/a.ts')).toBe(false)
  })
})

test('counting findings with a file named __proto__ does not touch the prototype', () => {
  const c = countFindings(
    [{ id: 'x', pattern: 'a', files: ['*'], message: 'm' }],
    [{ regra: 'x', arquivo: '__proto__', linha: 1, trecho: 'a' }],
  )
  expect(Object.getOwnPropertyNames(c.x ?? {})).toEqual(['__proto__'])
  expect(Object.getPrototypeOf(c.x)).toBe(Object.prototype)
})
