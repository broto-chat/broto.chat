import { expect, test } from 'bun:test'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { compareRatchet, countFindings, proofCommand, proofFailures } from '../packages/types/src/contract'
import { temporaryFolder } from '../packages/types/src/temporary'
import { readContract, readRatchet, ruleProof, runRules } from './verify'

const ROOT = join(import.meta.dir, '..')

test('the repository broto.json is valid and has gates and rules', () => {
  const c = readContract(ROOT)
  expect(c.gates.map((p) => p.name)).toEqual(expect.arrayContaining(['lint', 'typecheck', 'testes']))
  expect(c.rules.length).toBeGreaterThan(0)
})

test('the code does not exceed the ratchet, and the ratchet does not sit above the code', () => {
  const c = readContract(ROOT)
  const findings = runRules(ROOT, c)
  const comp = compareRatchet(readRatchet(ROOT, c), countFindings(c.rules, findings))
  expect(comp.piorou).toEqual([])
  expect(comp.melhorou).toEqual([])
})

test('every rule in broto.json proves what it says with its own examples', async () => {
  expect(await ruleProof(readContract(ROOT))).toEqual([])
})

test('the proof uses git, with a POSIX class, and flags an example that does not behave', async () => {
  const rule = { id: 'junto', pattern: 'a[[:space:]]b', files: ['*'], message: 'm' }
  const contract = (matches: string[], notMatch: string[]) => ({
    version: 1 as const,
    gates: [],
    rules: [{ ...rule, examples: { matches, nonMatches: notMatch } }],
  })
  expect(await ruleProof(contract(['a b', 'a\tb'], ['a:b', 'ab']))).toEqual([])
  expect(await ruleProof(contract(['ab'], ['a b']))).toEqual([
    'rule junto: the example "ab" should be caught and is not',
    'rule junto: the example "a b" should not be caught and is',
  ])
})

test('the path rule proof goes through the same git pathspecs', async () => {
  const rule = {
    id: 'md-fora',
    type: 'file' as const,
    pattern: '\\.md$',
    files: ['*', ':(exclude)docs/*'],
    message: 'm',
    examples: { matches: ['src/NOTAS.md', 'docs/a.md'], nonMatches: ['src/a.ts'] },
  }
  expect(await ruleProof({ version: 1, gates: [], rules: [rule] })).toEqual([
    'rule md-fora: the example "docs/a.md" should be caught and is not',
  ])
})

test('the size rule proof counts lines with git', async () => {
  const rule = (matches: number[], notMatch: number[]) => ({
    id: 'grande',
    type: 'lines' as const,
    limit: 10,
    files: ['*.ts'],
    message: 'm',
    examples: { matches, nonMatches: notMatch },
  })
  expect(await ruleProof({ version: 1, gates: [], rules: [rule([11, 500], [10, 1])] })).toEqual([])
  expect(await ruleProof({ version: 1, gates: [], rules: [rule([10], [11])] })).toEqual([
    'rule grande: the example "10 lines" should be caught and is not',
    'rule grande: the example "11 lines" should not be caught and is',
  ])
})

test('rules and proofs give the same result in any terminal locale', () => {
  const rule = readContract(ROOT).rules.find((r) => r.id === 'loose-text')
  if (!rule) throw new Error('missing the loose-text rule')
  const dir = temporaryFolder('verify-locale-')
  try {
    mkdirSync(join(dir, 'apps/web/src'), { recursive: true })
    writeFileSync(join(dir, 'apps/web/src/a.tsx'), '        ·\n        Álbum\n')
    Bun.spawnSync(['git', 'init', '-q'], { cwd: dir })
    const script = `import { runRules } from ${JSON.stringify(join(ROOT, 'scripts/verify.ts'))}
      const rules = [${JSON.stringify(rule)}]
      console.log(JSON.stringify(runRules(${JSON.stringify(dir)}, { rules } as never).map((f) => f.linha)))`
    const { LANG, LC_ALL, LC_CTYPE, ...unset } = process.env
    for (const env of [unset, { ...unset, LC_ALL: 'C' }, { ...unset, LC_ALL: 'C.UTF-8' }]) {
      const found = Bun.spawnSync([process.execPath, '-e', script], { env })
      expect(found.stdout.toString().trim()).toBe('[2]')
      const proof = Bun.spawnSync(['sh', '-c', proofCommand(rule)], { env })
      expect(proofFailures(rule, proof.stdout.toString())).toEqual([])
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

const legacyProject = (ratchet?: object) => {
  const dir = temporaryFolder('verify-legacy-')
  mkdirSync(join(dir, 'src'), { recursive: true })
  writeFileSync(join(dir, 'src/a.ts'), 'const x = y as any\nconst z = w as any\n')
  writeFileSync(
    join(dir, 'broto.json'),
    JSON.stringify({
      versao: 1,
      portoes: [],
      regras: [
        {
          id: 'sem-any',
          padrao: 'as any([^A-Za-z0-9_]|$)',
          arquivos: ['*.ts'],
          mensagem: 'No any.',
          exemplos: { casa: ['const x = y as any'], naoCasa: ['const x = y as unknown'] },
        },
      ],
    }),
  )
  if (ratchet) writeFileSync(join(dir, 'broto.catraca.json'), JSON.stringify(ratchet))
  Bun.spawnSync(['git', 'init', '-q'], { cwd: dir })
  return dir
}

const verifyIn = (dir: string, ...args: string[]) =>
  Bun.spawnSync([process.execPath, join(ROOT, 'scripts/verify.ts'), '--raiz', dir, ...args], {
    env: { ...process.env, LC_ALL: 'C.UTF-8' },
  })

test('a project with the old contract keys and no ratchet adopts a rule into the new file name', () => {
  const dir = legacyProject()
  try {
    expect(readContract(dir).rules.map((r) => r.id)).toEqual(['no-any'])
    expect(verifyIn(dir, '--adotar', 'sem-any').exitCode).toBe(0)
    expect(JSON.parse(readFileSync(join(dir, 'broto.ratchet.json'), 'utf8'))).toEqual({
      'no-any': { 'src/a.ts': 2 },
    })
    expect(existsSync(join(dir, 'broto.catraca.json'))).toBe(false)
    expect(verifyIn(dir).exitCode).toBe(0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the old ratchet file name and rule ids are still read, and lowering writes the file where it was', () => {
  const dir = legacyProject({ 'sem-any': { 'src/a.ts': 5 } })
  try {
    expect(readRatchet(dir, readContract(dir))).toEqual({ 'no-any': { 'src/a.ts': 5 } })
    expect(verifyIn(dir).exitCode).toBe(1)
    expect(verifyIn(dir, '--descer').exitCode).toBe(0)
    expect(JSON.parse(readFileSync(join(dir, 'broto.catraca.json'), 'utf8'))).toEqual({
      'no-any': { 'src/a.ts': 2 },
    })
    expect(existsSync(join(dir, 'broto.ratchet.json'))).toBe(false)
    writeFileSync(join(dir, 'src/b.ts'), 'const q = r as any\n')
    expect(verifyIn(dir).exitCode).toBe(1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
