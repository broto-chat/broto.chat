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
      'sem-any',
      'checagem-desligada',
      'timer-zero',
      'console-solto',
      'todo-sem-dono',
      'sem-comentario',
    ])
    expect(validateContract({ versao: 1, portoes: [], regras: rules }, { exigeExemplos: true }).ok).toBe(true)
    expect(rules[0]?.arquivos.slice(0, 5)).toEqual(['*.ts', '*.tsx', '*.mts', '*.cts', ':!*.test.*'])
    expect(rules.find((r) => r.id === 'console-solto')?.arquivos).toContain(':!scripts/*')
  })

  test('a rule only catches the language that understands it', () => {
    const rules = initialRules(['py'])
    expect(rules.map((r) => r.id)).toEqual(['checagem-desligada', 'todo-sem-dono'])
    expect(rules[0]?.arquivos[0]).toBe('*.py')
    expect(initialRules(['chaves']).map((r) => r.id)).toEqual(['todo-sem-dono'])
    expect(initialRules([])).toEqual([])
  })

  test('each rule proves what it says on real git', () => {
    for (const r of initialRules(['ts', 'js', 'py', 'rb', 'go', 'chaves']))
      expect(proofFailures(r, run(proofCommand(r)))).toEqual([])
  })
})
