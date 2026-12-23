import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const PASTA_DAS_FUNCOES = join(import.meta.dir, '..', 'apps', 'web', 'src', 'funcoes')
export const INDICE_DAS_FUNCOES = join(PASTA_DAS_FUNCOES, 'indice.ts')

export const nomeDoImport = (pasta: string) => pasta.replace(/-([a-z])/g, (_, l: string) => l.toUpperCase())

export function pastasComRota(pastas: { nome: string; temRota: boolean }[]) {
  return pastas
    .filter((p) => /^[a-z][a-z0-9-]*$/.test(p.nome) && p.temRota)
    .map((p) => p.nome)
    .sort()
}

export function indiceDasFuncoes(pastas: string[]) {
  const nomes = pastas.map(nomeDoImport)
  const numaLinha = `export const FUNCOES: Funcao[] = [${nomes.join(', ')}]`
  const lista =
    numaLinha.length <= 110
      ? [numaLinha]
      : ['export const FUNCOES: Funcao[] = [', ...nomes.map((n) => `  ${n},`), ']']
  const imports = [
    { de: './funcao', linha: "import type { Funcao } from './funcao'" },
    ...pastas.map((p) => ({
      de: `./${p}/rota`,
      linha: `import { funcao as ${nomeDoImport(p)} } from './${p}/rota'`,
    })),
  ].sort((a, b) => (a.de < b.de ? -1 : a.de > b.de ? 1 : 0))
  return [...imports.map((i) => i.linha), '', ...lista, ''].join('\n')
}

const lePastas = () =>
  readdirSync(PASTA_DAS_FUNCOES)
    .filter((n) => statSync(join(PASTA_DAS_FUNCOES, n)).isDirectory())
    .map((nome) => ({ nome, temRota: readdirSync(join(PASTA_DAS_FUNCOES, nome)).includes('rota.tsx') }))

export const pastasDasFuncoes = () => pastasComRota(lePastas())

export const indiceEsperado = () => indiceDasFuncoes(pastasDasFuncoes())

export const indiceGravado = () => readFileSync(INDICE_DAS_FUNCOES, 'utf8')

if (import.meta.main) {
  writeFileSync(INDICE_DAS_FUNCOES, indiceEsperado())
  console.log(`funcoes/indice.ts: ${pastasDasFuncoes().length} function(s)`)
}
