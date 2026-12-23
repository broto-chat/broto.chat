import { describe, expect, test } from 'bun:test'
import { comandoDaProva, falhasDaProva, validaContrato } from './contrato'
import { linguagensDoProjeto, regrasIniciais } from './contratoInicial'

const roda = (c: string) => {
  const p = Bun.spawnSync(['sh', '-c', c], { stdout: 'pipe', stderr: 'pipe' })
  return `${p.stdout}${p.stderr}`
}

describe('contract born in a client project', () => {
  test('finds languages by file extension', () => {
    expect(linguagensDoProjeto('tsx\nmd\njson\npy\n')).toEqual(['ts', 'py'])
    expect(linguagensDoProjeto('MJS\n')).toEqual(['js'])
    expect(linguagensDoProjeto('md\nyml\n')).toEqual([])
  })

  test('TypeScript gets the six rules, each with examples', () => {
    const regras = regrasIniciais(['ts'])
    expect(regras.map((r) => r.id)).toEqual([
      'sem-any',
      'checagem-desligada',
      'timer-zero',
      'console-solto',
      'todo-sem-dono',
      'sem-comentario',
    ])
    expect(validaContrato({ versao: 1, portoes: [], regras }, { exigeExemplos: true }).ok).toBe(true)
    expect(regras[0]?.arquivos.slice(0, 5)).toEqual(['*.ts', '*.tsx', '*.mts', '*.cts', ':!*.test.*'])
    expect(regras.find((r) => r.id === 'console-solto')?.arquivos).toContain(':!scripts/*')
  })

  test('a rule only catches the language that understands it', () => {
    const regras = regrasIniciais(['py'])
    expect(regras.map((r) => r.id)).toEqual(['checagem-desligada', 'todo-sem-dono'])
    expect(regras[0]?.arquivos[0]).toBe('*.py')
    expect(regrasIniciais(['chaves']).map((r) => r.id)).toEqual(['todo-sem-dono'])
    expect(regrasIniciais([])).toEqual([])
  })

  test('each rule proves what it says on real git', () => {
    for (const r of regrasIniciais(['ts', 'js', 'py', 'rb', 'go', 'chaves']))
      expect(falhasDaProva(r, roda(comandoDaProva(r)))).toEqual([])
  })
})
