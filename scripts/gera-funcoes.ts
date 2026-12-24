import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const PASTA_DAS_FUNCOES = join(import.meta.dir, '..', 'apps', 'web', 'src', 'functions')
export const INDICE_DAS_FUNCOES = join(PASTA_DAS_FUNCOES, 'index.ts')

export const nomeDoImport = (pasta: string) => pasta.replace(/-([a-z])/g, (_, l: string) => l.toUpperCase())

export function pastasComRota(pastas: { nome: string; temRota: boolean }[]) {
  return pastas
    .filter((p) => /^[a-z][a-z0-9-]*$/.test(p.nome) && p.temRota)
    .map((p) => p.nome)
    .sort()
}

export function indiceDasFuncoes(pastas: string[]) {
  const nomes = pastas.map(nomeDoImport)
  const numaLinha = `export const FUNCTIONS: AppFunction[] = [${nomes.join(', ')}]`
  const lista =
    numaLinha.length <= 110
      ? [numaLinha]
      : ['export const FUNCTIONS: AppFunction[] = [', ...nomes.map((n) => `  ${n},`), ']']
  const imports = [
    { de: './appFunction', linha: "import type { AppFunction } from './appFunction'" },
    ...pastas.map((p) => ({
      de: `./${p}/route`,
      linha: `import { appFunction as ${nomeDoImport(p)} } from './${p}/route'`,
    })),
  ].sort((a, b) => (a.de < b.de ? -1 : a.de > b.de ? 1 : 0))
  return [...imports.map((i) => i.linha), '', ...lista, ''].join('\n')
}

const lePastas = () =>
  readdirSync(PASTA_DAS_FUNCOES)
    .filter((n) => statSync(join(PASTA_DAS_FUNCOES, n)).isDirectory())
    .map((nome) => ({ nome, temRota: readdirSync(join(PASTA_DAS_FUNCOES, nome)).includes('route.tsx') }))

export const pastasDasFuncoes = () => pastasComRota(lePastas())

export const indiceEsperado = () => indiceDasFuncoes(pastasDasFuncoes())

export const indiceGravado = () => readFileSync(INDICE_DAS_FUNCOES, 'utf8')

if (import.meta.main) {
  writeFileSync(INDICE_DAS_FUNCOES, indiceEsperado())
  console.log(`functions/index.ts: ${pastasDasFuncoes().length} function(s)`)
}
