import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  acharArquivos,
  buscarNoCodigo,
  casadorDeGlob,
  LIMITES_CODIGO,
  mostraAchar,
  mostraBusca,
  nomeDeSegredo,
  trecho,
  trocaNoTexto,
} from './codigo'
import { pastaTemporaria } from './temporaria'

let pasta = ''
let comum = ''
const escreve = (caminho: string, conteudo: string | Buffer) => {
  const alvo = join(pasta, caminho)
  mkdirSync(join(alvo, '..'), { recursive: true })
  writeFileSync(alvo, conteudo)
}

beforeAll(() => {
  pasta = pastaTemporaria('codigo-')
  escreve('projeto/src/conta.ts', 'export function soma(a: number, b: number) {\n  return a + b\n}\n')
  escreve('projeto/src/conta.test.ts', "import { soma } from './conta'\ntest('soma', () => soma(1, 2))\n")
  escreve('projeto/src/ui/Botao.tsx', 'export const Botao = () => <button>Soma</button>\n')
  escreve('projeto/README.md', '# Projeto\n\nUsa soma.\n')
  escreve('projeto/.env', 'CHAVE=soma-secreta\n')
  escreve('projeto/credentials.json', '{"soma": "secreta"}\n')
  escreve('projeto/node_modules/lib/index.js', 'module.exports = soma\n')
  escreve('projeto/dist/conta.js', 'function soma(){}\n')
  escreve('projeto/.github/workflows/ci.yml', 'run: bun test # soma\n')
  escreve('projeto/logo.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0x73, 0x6f, 0x6d, 0x61]))
  comum = pastaTemporaria('comum-')
  writeFileSync(join(comum, 'outro.ts'), 'soma()\n')
  symlinkSync(comum, join(pasta, 'compartilhada'), 'dir')
})
afterAll(() => {
  rmSync(pasta, { recursive: true, force: true })
  rmSync(comum, { recursive: true, force: true })
})

describe('glob', () => {
  test('without a slash, it matches the name in any folder', () => {
    const casa = casadorDeGlob('*.ts')
    expect(casa('src/conta.ts')).toBe(true)
    expect(casa('conta.ts')).toBe(true)
    expect(casa('conta.tsx')).toBe(false)
  })
  test('** crosses folders, {a,b} chooses, [] is a class', () => {
    expect(casadorDeGlob('src/**/*.ts')('src/conta.ts')).toBe(true)
    expect(casadorDeGlob('src/**/*.ts')('src/a/b/c.ts')).toBe(true)
    expect(casadorDeGlob('src/**/*.ts')('lib/c.ts')).toBe(false)
    expect(casadorDeGlob('*.{ts,tsx}')('ui/Botao.tsx')).toBe(true)
    expect(casadorDeGlob('src/{ui,lib}/**/*.{ts,tsx}')('src/lib/a/b.ts')).toBe(true)
    expect(casadorDeGlob('arquivo[0-9].txt')('arquivo7.txt')).toBe(true)
    expect(casadorDeGlob('arquivo[!0-9].txt')('arquivo7.txt')).toBe(false)
    expect(casadorDeGlob('a?c')('abc')).toBe(true)
    expect(casadorDeGlob('a.b')('axb')).toBe(false)
    expect(casadorDeGlob('(a+)+')('(a+)+')).toBe(true)
  })
  test('a pattern built to hang answers right away', () => {
    const t0 = Date.now()
    const casa = casadorDeGlob('**/**/**/**/**/**/*a*a*a*a*a*a*a*a*a*a*a*b')
    expect(casa(`${'x/'.repeat(40)}${'a'.repeat(200)}`)).toBe(false)
    expect(Date.now() - t0).toBeLessThan(500)
    expect(() => casadorDeGlob('{a,b}{c,d}{e,f}{g,h}{i,j}{k,l}{m,n}')).toThrow('too many alternatives')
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
      expect(nomeDeSegredo(n)).toBe(true)
    for (const n of ['conta.ts', 'secretaria.ts', 'README.md', 'keyboard.ts'])
      expect(nomeDeSegredo(n)).toBe(false)
  })
})

describe('search the code', () => {
  test('finds in sources and skips dependencies, build, hidden, secrets, binaries and links', async () => {
    const r = await buscarNoCodigo(pasta, pasta, { padrao: 'soma' })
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
    const inicio = join(pasta, 'projeto')
    const semCaixa = await buscarNoCodigo(pasta, inicio, {
      padrao: 'SOMA',
      ignorarMaiusculas: true,
      arquivos: '*.tsx',
    })
    expect(semCaixa.achados).toEqual([
      { caminho: 'projeto/src/ui/Botao.tsx', linha: 1, texto: expect.any(String) },
    ])
    const re = await buscarNoCodigo(pasta, inicio, { padrao: '^export (function|const)', regex: true })
    expect(re.achados.map((a) => a.caminho)).toEqual(['projeto/src/conta.ts', 'projeto/src/ui/Botao.tsx'])
    const doInicio = await buscarNoCodigo(pasta, inicio, { padrao: 'soma', arquivos: 'src/*.ts' })
    expect(doInicio.achados.map((a) => a.caminho)).toEqual([
      'projeto/src/conta.test.ts',
      'projeto/src/conta.test.ts',
      'projeto/src/conta.ts',
    ])
    await expect(buscarNoCodigo(pasta, inicio, { padrao: '(', regex: true })).rejects.toThrow(
      'invalid regular expression',
    )
  })

  test('a regular expression that hangs is stopped and does not hang the caller', async () => {
    escreve('trava/a.txt', `${'a'.repeat(200)}\n`)
    const t0 = Date.now()
    await expect(
      buscarNoCodigo(pasta, join(pasta, 'trava'), { padrao: 'a*a*a*a*a*a*c', regex: true }),
    ).rejects.toThrow('took more than 2 s in trava/a.txt')
    expect(Date.now() - t0).toBeLessThan(4_000)
  })

  test('the requested folder gets in even if it is a link or hidden', async () => {
    const link = await buscarNoCodigo(pasta, join(pasta, 'compartilhada'), { padrao: 'soma' })
    expect(link.achados.map((a) => a.caminho)).toEqual(['compartilhada/outro.ts'])
    const oculta = await buscarNoCodigo(pasta, join(pasta, 'projeto/.github'), { padrao: 'soma' })
    expect(oculta.achados.map((a) => a.caminho)).toEqual(['projeto/.github/workflows/ci.yml'])
  })

  test('surrounding context and a cut with a warning', async () => {
    const r = await buscarNoCodigo(pasta, join(pasta, 'projeto/src/conta.ts'), {
      padrao: 'return',
      contexto: 1,
    })
    expect(r.achados[0]?.linha).toBe(2)
    expect(r.achados[0]?.depois).toEqual(['}'])
    expect(mostraBusca(r, 'return')).toBe(
      'projeto/src/conta.ts\n  1- export function soma(a: number, b: number) {\n  2:   return a + b\n  3- }',
    )
    const cortada = await buscarNoCodigo(pasta, pasta, { padrao: 'soma', max: 2 })
    expect(cortada).toMatchObject({ cortado: true })
    expect(cortada.achados).toHaveLength(2)
    expect(mostraBusca(cortada, 'soma')).toContain('Showing the first 2 matches of "soma". Narrow')
    expect(mostraBusca({ achados: [], cortado: false, parou: null }, 'x')).toBe('Nothing found.')
  })

  test('a huge line shows only around the finding', async () => {
    escreve('min/app.js', `${'a'.repeat(5000)}soma${'b'.repeat(5000)}`)
    const r = await buscarNoCodigo(pasta, join(pasta, 'min'), { padrao: 'soma' })
    expect(r.achados[0]?.texto.length).toBeLessThanOrEqual(LIMITES_CODIGO.linha + 2)
    expect(r.achados[0]?.texto).toContain('soma')
  })
})

describe('find files', () => {
  test('by name, from the requested folder, without dependencies', async () => {
    const r = await acharArquivos(pasta, join(pasta, 'projeto'), '**/*.test.ts')
    expect(r.caminhos).toEqual(['projeto/src/conta.test.ts'])
    const ts = await acharArquivos(pasta, pasta, '*.{ts,tsx}')
    expect(ts.caminhos).toEqual([
      'projeto/src/conta.test.ts',
      'projeto/src/conta.ts',
      'projeto/src/ui/Botao.tsx',
    ])
    expect(mostraAchar(ts)).toBe(ts.caminhos.join('\n'))
  })
  test('hidden only when the pattern asks', async () => {
    expect((await acharArquivos(pasta, pasta, '*.yml')).caminhos).toEqual([])
    expect((await acharArquivos(pasta, pasta, '.github/**/*.yml')).caminhos).toEqual([])
    expect((await acharArquivos(pasta, join(pasta, 'projeto'), '.github/**/*.yml')).caminhos).toEqual([
      'projeto/.github/workflows/ci.yml',
    ])
  })
})

describe('snippet', () => {
  const texto = Array.from({ length: 10 }, (_, i) => `linha ${i + 1}`).join('\n')

  test('a file that fits comes back as is', () => {
    expect(trecho(texto, 1000)).toBe(texto)
  })
  test('a requested snippet says the lines and how to continue', () => {
    expect(trecho(texto, 1000, 3, 2)).toBe(
      '[lines 3 to 4 of 10]\nlinha 3\nlinha 4\n[continues: ler_arquivo with de_linha 5]',
    )
    expect(trecho(texto, 1000, 9)).toBe('[lines 9 to 10 of 10]\nlinha 9\nlinha 10')
    expect(trecho(texto, 1000, 20)).toBe('The file has 10 lines; there is no line 20.')
  })
  test('a large file cuts at a whole line', () => {
    expect(trecho(texto, 30)).toBe(
      '[lines 1 to 3 of 10]\nlinha 1\nlinha 2\nlinha 3\n[continues: ler_arquivo with de_linha 4]',
    )
  })
  test('a single line over the limit comes out cut, and the snippet continues', () => {
    expect(trecho(`${'x'.repeat(50)}\nfim`, 10)).toBe(
      `[lines 1 to 1 of 2]\n${'x'.repeat(10)}…\n[continues: ler_arquivo with de_linha 2]`,
    )
  })
})

describe('replace in text', () => {
  const codigo = 'const a = 1\nconst b = 2\nconst a2 = 1\n'

  test('replaces the unique snippet and says which line', () => {
    expect(trocaNoTexto(codigo, 'const b = 2', 'const b = 3')).toEqual({
      texto: 'const a = 1\nconst b = 3\nconst a2 = 1\n',
      trocas: 1,
      linhas: [2],
    })
  })
  test('a repeated snippet asks for more context or all of them', () => {
    expect(() => trocaNoTexto(codigo, '= 1', '= 9')).toThrow('appears 2 times (lines 1, 3)')
    expect(trocaNoTexto(codigo, '= 1', '= 9', true).texto).toBe('const a = 9\nconst b = 2\nconst a2 = 9\n')
  })
  test('a missing, empty or equal snippet explains itself', () => {
    expect(() => trocaNoTexto(codigo, 'const c', 'x')).toThrow('is not in the file')
    expect(() => trocaNoTexto(codigo, '', 'x')).toThrow('say the snippet')
    expect(() => trocaNoTexto(codigo, 'a', 'a')).toThrow('same as the old one')
  })
  test('$ in the new text goes in as is', () => {
    expect(trocaNoTexto(codigo, 'const b = 2', "const b = '$&$1'").texto).toContain("const b = '$&$1'")
  })
  test('a file with Windows line endings accepts the snippet with \\n', () => {
    const win = 'linha 1\r\nlinha 2\r\nlinha 3\r\n'
    expect(trocaNoTexto(win, 'linha 1\nlinha 2', 'linha 1\nnova').texto).toBe(
      'linha 1\r\nnova\r\nlinha 3\r\n',
    )
  })
})
