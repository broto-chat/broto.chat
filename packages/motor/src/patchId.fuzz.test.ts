import { describe, expect, test } from 'bun:test'
import { realpathSync, rmSync } from 'node:fs'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import fc from 'fast-check'
import { patchId } from './patchId'

const pasta = realpathSync(pastaTemporaria('broto-patch-fuzz-'))
process.on('exit', () => rmSync(pasta, { recursive: true, force: true }))
const env = { PATH: process.env.PATH ?? '', HOME: pasta, GIT_CONFIG_NOSYSTEM: '1' }

const doGit = (diff: string) => {
  const p = Bun.spawnSync(['git', 'patch-id', '--stable'], { cwd: pasta, env, stdin: Buffer.from(diff) })
  return `${p.stdout}`.split(' ')[0] || null
}

interface Trecho {
  inicio: number
  linhas: [' ' | '-' | '+', string][]
}
interface Arquivo {
  nome: string
  indice: string
  trechos: Trecho[]
}

const conteudo = fc.stringMatching(/^[a-z0-9{}();=.]( ?[a-z0-9{}();=.\t]){0,12}$/)
const linha = fc.tuple(fc.constantFrom<' ' | '-' | '+'>(' ', '-', '+'), conteudo)
const trecho = fc.record({
  inicio: fc.integer({ min: 1, max: 900 }),
  linhas: fc.array(linha, { minLength: 1, maxLength: 8 }).filter((l) => l.some(([s]) => s !== ' ')),
})
const hexa = fc.stringMatching(/^[0-9a-f]{7}$/)
const arquivos = fc.uniqueArray(
  fc.record({
    nome: fc.stringMatching(/^[a-z]{1,8}\.ts$/),
    indice: hexa,
    trechos: fc.array(trecho, { minLength: 1, maxLength: 3 }),
  }),
  { minLength: 1, maxLength: 4, selector: (a) => a.nome },
)

const escreve = (lista: Arquivo[]) =>
  lista
    .flatMap((a) => [
      `diff --git a/${a.nome} b/${a.nome}`,
      `index ${a.indice}..${[...a.indice].reverse().join('')} 100644`,
      `--- a/${a.nome}`,
      `+++ b/${a.nome}`,
      ...a.trechos.flatMap((t) => {
        const antes = t.linhas.filter(([s]) => s !== '+').length
        const depois = t.linhas.filter(([s]) => s !== '-').length
        return [`@@ -${t.inicio},${antes} +${t.inicio},${depois} @@`, ...t.linhas.map(([s, c]) => `${s}${c}`)]
      }),
    ])
    .map((l) => `${l}\n`)
    .join('')

describe('fuzz do patch-id', () => {
  test('igual ao git patch-id --stable em diffs ao acaso', () => {
    fc.assert(
      fc.property(arquivos, (lista) => {
        const diff = escreve(lista)
        expect(patchId(diff)).toBe(doGit(diff))
      }),
      { numRuns: 60 },
    )
  })

  test('não muda com a ordem dos arquivos, a posição dos trechos nem os ids do index', () => {
    fc.assert(
      fc.property(arquivos, fc.integer({ min: 1, max: 500 }), hexa, (lista, desvio, outro) => {
        const mexido = [...lista].reverse().map((a) => ({
          ...a,
          indice: outro,
          trechos: a.trechos.map((t) => ({ ...t, inicio: t.inicio + desvio })),
        }))
        expect(patchId(escreve(mexido))).toBe(patchId(escreve(lista)))
      }),
    )
  })

  test('não muda com espaços dentro das linhas', () => {
    fc.assert(
      fc.property(arquivos, (lista) => {
        const espacado = lista.map((a) => ({
          ...a,
          trechos: a.trechos.map((t) => ({
            ...t,
            linhas: t.linhas.map(([s, c]): [' ' | '-' | '+', string] => [s, `  ${c.split('').join(' ')}\t`]),
          })),
        }))
        expect(patchId(escreve(espacado))).toBe(patchId(escreve(lista)))
      }),
    )
  })

  test('uma linha a mais muda o patch-id', () => {
    fc.assert(
      fc.property(arquivos, conteudo, (lista, extra) => {
        const [primeiro, ...resto] = lista as [Arquivo, ...Arquivo[]]
        const [t, ...outros] = primeiro.trechos as [Trecho, ...Trecho[]]
        const mais = [
          { ...primeiro, trechos: [{ ...t, linhas: [...t.linhas, ['+', `${extra}x`]] }, ...outros] },
          ...resto,
        ]
        expect(patchId(escreve(mais as Arquivo[]))).not.toBe(patchId(escreve(lista)))
      }),
    )
  })
})
