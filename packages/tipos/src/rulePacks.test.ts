import { describe, expect, test } from 'bun:test'
import { comandoDaProva, falhasDaProva, validaContrato } from './contrato'
import { packsFor, usesReact } from './rulePacks'

const roda = (c: string) => {
  const p = Bun.spawnSync(['sh', '-c', c], { stdout: 'pipe', stderr: 'pipe' })
  return `${p.stdout}${p.stderr}`
}

describe('optional rule packs by stack', () => {
  test('any language gets the file size pack, on by default', () => {
    const [pack] = packsFor({ linguagens: ['py'], react: false })
    expect(pack?.id).toBe('file-size')
    expect(pack?.byDefault).toBe(true)
    expect(pack?.rule).toMatchObject({ id: 'arquivo-grande', tipo: 'linhas', limite: 800 })
    expect(pack?.rule.arquivos).toEqual([
      '*.py',
      ':!*.test.*',
      ':!*.spec.*',
      ':!*_test.*',
      ':!test_*.py',
      ':!*.min.js',
    ])
    expect(packsFor({ linguagens: [], react: true })).toEqual([])
  })

  test('React gets sem-useeffect, offered and not on by default, only on JS and TS files', () => {
    const react = packsFor({ linguagens: ['ts', 'py'], react: true }).find((p) => p.id === 'react')
    expect(react?.byDefault).toBe(false)
    expect(react?.rule.arquivos).toContain('*.tsx')
    expect(react?.rule.arquivos).not.toContain('*.py')
    expect(react?.rule.arquivos).toContain(':!*hooks/*')
    expect(packsFor({ linguagens: ['py'], react: true }).map((p) => p.id)).toEqual(['file-size'])
  })

  test('React is read from the package.json dependencies', () => {
    expect(usesReact(JSON.stringify({ dependencies: { react: '^19' } }))).toBe(true)
    expect(usesReact(JSON.stringify({ peerDependencies: { react: '*' } }))).toBe(true)
    expect(usesReact(JSON.stringify({ dependencies: { 'react-native-web': '1' } }))).toBe(false)
    expect(usesReact('{oops')).toBe(false)
  })

  test('each pack is valid and proves its examples in the real git', () => {
    for (const p of packsFor({ linguagens: ['ts', 'js', 'py', 'go'], react: true })) {
      expect(validaContrato({ versao: 1, portoes: [], regras: [p.rule] }, { exigeExemplos: true }).ok).toBe(
        true,
      )
      expect(falhasDaProva(p.rule, roda(comandoDaProva(p.rule)))).toEqual([])
    }
  })
})
