import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  CODE_LIMITS,
  findFiles,
  globMatcher,
  searchInCode,
  secretName,
  showFind,
  showSearch,
  snippet,
  swapInText,
} from './code'
import { temporaryFolder } from './temporary'

let folder = ''
let common = ''
const write = (path: string, content: string | Buffer) => {
  const target = join(folder, path)
  mkdirSync(join(target, '..'), { recursive: true })
  writeFileSync(target, content)
}

beforeAll(() => {
  folder = temporaryFolder('codigo-')
  write('projeto/src/conta.ts', 'export function soma(a: number, b: number) {\n  return a + b\n}\n')
  write('projeto/src/conta.test.ts', "import { soma } from './conta'\ntest('soma', () => soma(1, 2))\n")
  write('projeto/src/ui/Botao.tsx', 'export const Botao = () => <button>Soma</button>\n')
  write('projeto/README.md', '# Projeto\n\nUsa soma.\n')
  write('projeto/.env', 'CHAVE=soma-secreta\n')
  write('projeto/credentials.json', '{"soma": "secreta"}\n')
  write('projeto/node_modules/lib/index.js', 'module.exports = soma\n')
  write('projeto/dist/conta.js', 'function soma(){}\n')
  write('projeto/.github/workflows/ci.yml', 'run: bun test # soma\n')
  write('projeto/logo.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0x73, 0x6f, 0x6d, 0x61]))
  common = temporaryFolder('comum-')
  writeFileSync(join(common, 'outro.ts'), 'soma()\n')
  symlinkSync(common, join(folder, 'compartilhada'), 'dir')
})
afterAll(() => {
  rmSync(folder, { recursive: true, force: true })
  rmSync(common, { recursive: true, force: true })
})

describe('glob', () => {
  test('without a slash, it matches the name in any folder', () => {
    const match = globMatcher('*.ts')
    expect(match('src/conta.ts')).toBe(true)
    expect(match('conta.ts')).toBe(true)
    expect(match('conta.tsx')).toBe(false)
  })
  test('** crosses folders, {a,b} chooses, [] is a class', () => {
    expect(globMatcher('src/**/*.ts')('src/conta.ts')).toBe(true)
    expect(globMatcher('src/**/*.ts')('src/a/b/c.ts')).toBe(true)
    expect(globMatcher('src/**/*.ts')('lib/c.ts')).toBe(false)
    expect(globMatcher('*.{ts,tsx}')('ui/Botao.tsx')).toBe(true)
    expect(globMatcher('src/{ui,lib}/**/*.{ts,tsx}')('src/lib/a/b.ts')).toBe(true)
    expect(globMatcher('arquivo[0-9].txt')('arquivo7.txt')).toBe(true)
    expect(globMatcher('arquivo[!0-9].txt')('arquivo7.txt')).toBe(false)
    expect(globMatcher('a?c')('abc')).toBe(true)
    expect(globMatcher('a.b')('axb')).toBe(false)
    expect(globMatcher('(a+)+')('(a+)+')).toBe(true)
  })
  test('a pattern built to hang answers right away', () => {
    const t0 = Date.now()
    const match = globMatcher('**/**/**/**/**/**/*a*a*a*a*a*a*a*a*a*a*a*b')
    expect(match(`${'x/'.repeat(40)}${'a'.repeat(200)}`)).toBe(false)
    expect(Date.now() - t0).toBeLessThan(500)
    expect(() => globMatcher('{a,b}{c,d}{e,f}{g,h}{i,j}{k,l}{m,n}')).toThrow('too many alternatives')
  })
})

describe('secret by name', () => {
  test('keys, env and credentials are left out', () => {
    for (const n of [
      '.env',
      '.env.local',
      'id_rsa',
      'servidor.pem',
      'credentials.json',
      'app.secret.yml',
      'segredos.txt',
    ])
      expect(secretName(n)).toBe(true)
    for (const n of ['conta.ts', 'secretaria.ts', 'README.md', 'keyboard.ts'])
      expect(secretName(n)).toBe(false)
  })
})

describe('search the code', () => {
  test('finds in sources and skips dependencies, build, hidden, secrets, binaries and links', async () => {
    const r = await searchInCode(folder, folder, { padrao: 'soma' })
    expect(r.achados.map((a) => a.caminho)).toEqual([
      'projeto/README.md',
      'projeto/src/conta.test.ts',
      'projeto/src/conta.test.ts',
      'projeto/src/conta.ts',
    ])
    expect(r.achados[3]).toEqual({
      caminho: 'projeto/src/conta.ts',
      linha: 1,
      texto: expect.stringContaining('soma'),
    })
    expect(r.cortado).toBe(false)
  })

  test('uppercase, regex and filter by name', async () => {
    const start = join(folder, 'projeto')
    const withoutInbox = await searchInCode(folder, start, {
      padrao: 'SOMA',
      ignorarMaiusculas: true,
      arquivos: '*.tsx',
    })
    expect(withoutInbox.achados).toEqual([
      { caminho: 'projeto/src/ui/Botao.tsx', linha: 1, texto: expect.any(String) },
    ])
    const re = await searchInCode(folder, start, { padrao: '^export (function|const)', regex: true })
    expect(re.achados.map((a) => a.caminho)).toEqual(['projeto/src/conta.ts', 'projeto/src/ui/Botao.tsx'])
    const ofStart = await searchInCode(folder, start, { padrao: 'soma', arquivos: 'src/*.ts' })
    expect(ofStart.achados.map((a) => a.caminho)).toEqual([
      'projeto/src/conta.test.ts',
      'projeto/src/conta.test.ts',
      'projeto/src/conta.ts',
    ])
    await expect(searchInCode(folder, start, { padrao: '(', regex: true })).rejects.toThrow(
      'invalid regular expression',
    )
  })

  test('a regular expression that hangs is stopped and does not hang the caller', async () => {
    write('trava/a.txt', `${'a'.repeat(200)}\n`)
    const t0 = Date.now()
    await expect(
      searchInCode(folder, join(folder, 'trava'), { padrao: 'a*a*a*a*a*a*c', regex: true }),
    ).rejects.toThrow('took more than 2 s in trava/a.txt')
    expect(Date.now() - t0).toBeLessThan(4_000)
  })

  test('the requested folder gets in even if it is a link or hidden', async () => {
    const link = await searchInCode(folder, join(folder, 'compartilhada'), { padrao: 'soma' })
    expect(link.achados.map((a) => a.caminho)).toEqual(['compartilhada/outro.ts'])
    const hidden = await searchInCode(folder, join(folder, 'projeto/.github'), { padrao: 'soma' })
    expect(hidden.achados.map((a) => a.caminho)).toEqual(['projeto/.github/workflows/ci.yml'])
  })

  test('surrounding context and a cut with a warning', async () => {
    const r = await searchInCode(folder, join(folder, 'projeto/src/conta.ts'), {
      padrao: 'return',
      contexto: 1,
    })
    expect(r.achados[0]?.linha).toBe(2)
    expect(r.achados[0]?.depois).toEqual(['}'])
    expect(showSearch(r, 'return')).toBe(
      'projeto/src/conta.ts\n  1- export function soma(a: number, b: number) {\n  2:   return a + b\n  3- }',
    )
    const cut = await searchInCode(folder, folder, { padrao: 'soma', max: 2 })
    expect(cut).toMatchObject({ cortado: true })
    expect(cut.achados).toHaveLength(2)
    expect(showSearch(cut, 'soma')).toContain('Showing the first 2 matches of "soma". Narrow')
    expect(showSearch({ achados: [], cortado: false, parou: null }, 'x')).toBe('Nothing found.')
  })

  test('a huge line shows only around the finding', async () => {
    write('min/app.js', `${'a'.repeat(5000)}soma${'b'.repeat(5000)}`)
    const r = await searchInCode(folder, join(folder, 'min'), { padrao: 'soma' })
    expect(r.achados[0]?.texto.length).toBeLessThanOrEqual(CODE_LIMITS.linha + 2)
    expect(r.achados[0]?.texto).toContain('soma')
  })
})

describe('find files', () => {
  test('by name, from the requested folder, without dependencies', async () => {
    const r = await findFiles(folder, join(folder, 'projeto'), '**/*.test.ts')
    expect(r.caminhos).toEqual(['projeto/src/conta.test.ts'])
    const ts = await findFiles(folder, folder, '*.{ts,tsx}')
    expect(ts.caminhos).toEqual([
      'projeto/src/conta.test.ts',
      'projeto/src/conta.ts',
      'projeto/src/ui/Botao.tsx',
    ])
    expect(showFind(ts)).toBe(ts.caminhos.join('\n'))
  })
  test('hidden only when the pattern asks', async () => {
    expect((await findFiles(folder, folder, '*.yml')).caminhos).toEqual([])
    expect((await findFiles(folder, folder, '.github/**/*.yml')).caminhos).toEqual([])
    expect((await findFiles(folder, join(folder, 'projeto'), '.github/**/*.yml')).caminhos).toEqual([
      'projeto/.github/workflows/ci.yml',
    ])
  })
})

describe('snippet', () => {
  const text = Array.from({ length: 10 }, (_, i) => `linha ${i + 1}`).join('\n')

  test('a file that fits comes back as is', () => {
    expect(snippet(text, 1000)).toBe(text)
  })
  test('a requested snippet says the lines and how to continue', () => {
    expect(snippet(text, 1000, 3, 2)).toBe(
      '[lines 3 to 4 of 10]\nlinha 3\nlinha 4\n[continues: ler_arquivo with de_linha 5]',
    )
    expect(snippet(text, 1000, 9)).toBe('[lines 9 to 10 of 10]\nlinha 9\nlinha 10')
    expect(snippet(text, 1000, 20)).toBe('The file has 10 lines; there is no line 20.')
  })
  test('a large file cuts at a whole line', () => {
    expect(snippet(text, 30)).toBe(
      '[lines 1 to 3 of 10]\nlinha 1\nlinha 2\nlinha 3\n[continues: ler_arquivo with de_linha 4]',
    )
  })
  test('a single line over the limit comes out cut, and the snippet continues', () => {
    expect(snippet(`${'x'.repeat(50)}\nfim`, 10)).toBe(
      `[lines 1 to 1 of 2]\n${'x'.repeat(10)}…\n[continues: ler_arquivo with de_linha 2]`,
    )
  })
})

describe('replace in text', () => {
  const code = 'const a = 1\nconst b = 2\nconst a2 = 1\n'

  test('replaces the unique snippet and says which line', () => {
    expect(swapInText(code, 'const b = 2', 'const b = 3')).toEqual({
      texto: 'const a = 1\nconst b = 3\nconst a2 = 1\n',
      trocas: 1,
      linhas: [2],
    })
  })
  test('a repeated snippet asks for more context or all of them', () => {
    expect(() => swapInText(code, '= 1', '= 9')).toThrow('appears 2 times (lines 1, 3)')
    expect(swapInText(code, '= 1', '= 9', true).texto).toBe('const a = 9\nconst b = 2\nconst a2 = 9\n')
  })
  test('a missing, empty or equal snippet explains itself', () => {
    expect(() => swapInText(code, 'const c', 'x')).toThrow('is not in the file')
    expect(() => swapInText(code, '', 'x')).toThrow('say the snippet')
    expect(() => swapInText(code, 'a', 'a')).toThrow('same as the old one')
  })
  test('$ in the new text goes in as is', () => {
    expect(swapInText(code, 'const b = 2', "const b = '$&$1'").texto).toContain("const b = '$&$1'")
  })
  test('a file with Windows line endings accepts the snippet with \\n', () => {
    const win = 'linha 1\r\nlinha 2\r\nlinha 3\r\n'
    expect(swapInText(win, 'linha 1\nlinha 2', 'linha 1\nnova').texto).toBe('linha 1\r\nnova\r\nlinha 3\r\n')
  })
})
