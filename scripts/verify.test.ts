import { expect, test } from 'bun:test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { compareRatchet, countFindings, proofCommand, proofFailures } from '../packages/types/src/contract'
import { temporaryFolder } from '../packages/types/src/temporary'
import { readContract, readRatchet, ruleProof, runRules } from './verify'

const ROOT = join(import.meta.dir, '..')

test('the repository broto.json is valid and has gates and rules', () => {
  const c = readContract(ROOT)
  expect(c.portoes.map((p) => p.nome)).toEqual(expect.arrayContaining(['lint', 'typecheck', 'testes']))
  expect(c.regras.length).toBeGreaterThan(0)
})

test('the code does not exceed the ratchet, and the ratchet does not sit above the code', () => {
  const c = readContract(ROOT)
  const findings = runRules(ROOT, c)
  const comp = compareRatchet(readRatchet(ROOT, c), countFindings(c.regras, findings))
  expect(comp.piorou).toEqual([])
  expect(comp.melhorou).toEqual([])
})

test('every rule in broto.json proves what it says with its own examples', async () => {
  expect(await ruleProof(readContract(ROOT))).toEqual([])
})

test('the proof uses git, with a POSIX class, and flags an example that does not behave', async () => {
  const rule = { id: 'junto', padrao: 'a[[:space:]]b', arquivos: ['*'], mensagem: 'm' }
  const contract = (matches: string[], notMatch: string[]) => ({
    versao: 1 as const,
    portoes: [],
    regras: [{ ...rule, exemplos: { casa: matches, naoCasa: notMatch } }],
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
    tipo: 'arquivo' as const,
    padrao: '\\.md$',
    arquivos: ['*', ':(exclude)docs/*'],
    mensagem: 'm',
    exemplos: { casa: ['src/NOTAS.md', 'docs/a.md'], naoCasa: ['src/a.ts'] },
  }
  expect(await ruleProof({ versao: 1, portoes: [], regras: [rule] })).toEqual([
    'rule md-fora: the example "docs/a.md" should be caught and is not',
  ])
})

test('the size rule proof counts lines with git', async () => {
  const rule = (matches: number[], notMatch: number[]) => ({
    id: 'grande',
    tipo: 'linhas' as const,
    limite: 10,
    arquivos: ['*.ts'],
    mensagem: 'm',
    exemplos: { casa: matches, naoCasa: notMatch },
  })
  expect(await ruleProof({ versao: 1, portoes: [], regras: [rule([11, 500], [10, 1])] })).toEqual([])
  expect(await ruleProof({ versao: 1, portoes: [], regras: [rule([10], [11])] })).toEqual([
    'rule grande: the example "10 lines" should be caught and is not',
    'rule grande: the example "11 lines" should not be caught and is',
  ])
})

test('rules and proofs give the same result in any terminal locale', () => {
  const rule = readContract(ROOT).regras.find((r) => r.id === 'texto-solto')
  if (!rule) throw new Error('missing the texto-solto rule')
  const dir = temporaryFolder('verify-locale-')
  try {
    mkdirSync(join(dir, 'apps/web/src'), { recursive: true })
    writeFileSync(join(dir, 'apps/web/src/a.tsx'), '        ·\n        Álbum\n')
    Bun.spawnSync(['git', 'init', '-q'], { cwd: dir })
    const script = `import { runRules } from ${JSON.stringify(join(ROOT, 'scripts/verify.ts'))}
      const rules = [${JSON.stringify(rule)}]
      console.log(JSON.stringify(runRules(${JSON.stringify(dir)}, { regras: rules } as never).map((f) => f.linha)))`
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
