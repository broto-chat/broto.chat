import { describe, expect, test } from 'bun:test'
import { proofCommand, proofFailures, validateContract } from './contract'
import { initialRules, projectLanguages } from './initialContract'

const run = (c: string) => {
  const p = Bun.spawnSync(['sh', '-c', c], { stdout: 'pipe', stderr: 'pipe' })
  return `${p.stdout}${p.stderr}`
}

describe('contract born in a client project', () => {
  test('finds languages by file extension', () => {
    expect(projectLanguages('tsx\nmd\njson\npy\n')).toEqual(['ts', 'py'])
    expect(projectLanguages('MJS\n')).toEqual(['js'])
    expect(projectLanguages('md\nyml\n')).toEqual([])
  })

  test('TypeScript gets the six rules, each with examples', () => {
    const rules = initialRules(['ts'])
    expect(rules.map((r) => r.id)).toEqual([
      'no-any',
      'check-disabled',
      'zero-timer',
      'loose-console',
      'todo-without-owner',
      'no-comment',
    ])
    expect(validateContract({ version: 1, gates: [], rules }, { requireExamples: true }).ok).toBe(true)
    expect(rules[0]?.files.slice(0, 5)).toEqual(['*.ts', '*.tsx', '*.mts', '*.cts', ':!*.test.*'])
    expect(rules.find((r) => r.id === 'loose-console')?.files).toContain(':!scripts/*')
  })

  test('a rule only catches the language that understands it', () => {
    const rules = initialRules(['py'])
    expect(rules.map((r) => r.id)).toEqual(['check-disabled', 'todo-without-owner'])
    expect(rules[0]?.files[0]).toBe('*.py')
    expect(initialRules(['braces']).map((r) => r.id)).toEqual(['todo-without-owner'])
    expect(initialRules([])).toEqual([])
  })

  test('each rule proves what it says on real git', () => {
    for (const r of initialRules(['ts', 'js', 'py', 'rb', 'go', 'braces']))
      expect(proofFailures(r, run(proofCommand(r)))).toEqual([])
  })
})
