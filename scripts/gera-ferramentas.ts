import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const PASTA_DAS_FERRAMENTAS = join(import.meta.dir, '..', 'packages', 'engine', 'src', 'tools')
export const INDICE_DAS_FERRAMENTAS = join(PASTA_DAS_FERRAMENTAS, 'index.ts')

const FORA_DA_LISTA = new Set(['index.ts'])

export function ordemDoArquivo(conteudo: string): number | null {
  const m = /^export const [A-Z0-9_]+_ORDER = (\d+)$/m.exec(conteudo)
  return m ? Number(m[1]) : null
}

export function gruposDaPasta(arquivos: { nome: string; conteudo: string }[]) {
  return arquivos
    .filter(
      (a) =>
        /^[a-z][A-Za-z0-9]*\.ts$/.test(a.nome) && !FORA_DA_LISTA.has(a.nome) && !a.nome.startsWith('common'),
    )
    .map((a) => {
      const ordem = ordemDoArquivo(a.conteudo)
      if (ordem === null) throw new Error(`tools/${a.nome} does not export an ORDER`)
      return { grupo: a.nome.slice(0, -'.ts'.length), ordem }
    })
    .sort((a, b) => a.ordem - b.ordem || a.grupo.localeCompare(b.grupo))
    .map((a) => a.grupo)
}

const LARGURA_DO_BIOME = 110

function listaDosGrupos(grupos: string[]) {
  const umaLinha = `export const GROUPS: readonly (readonly Tool[])[] = [${grupos.join(', ')}]`
  if (umaLinha.length <= LARGURA_DO_BIOME) return umaLinha
  return ['export const GROUPS: readonly (readonly Tool[])[] = [', ...grupos.map((g) => `  ${g},`), ']'].join(
    '\n',
  )
}

export function indiceDasFerramentas(grupos: string[]) {
  const imports = [
    ...grupos.map((g) => ({ de: g, linha: `import { ${g}Tools as ${g} } from './${g}'` })),
    { de: 'common', linha: "import type { Tool } from './common'" },
  ].sort((a, b) => (a.de < b.de ? -1 : 1))
  return [...imports.map((i) => i.linha), '', listaDosGrupos(grupos), ''].join('\n')
}

const arquivosDaPasta = () =>
  readdirSync(PASTA_DAS_FERRAMENTAS).map((nome) => ({
    nome,
    conteudo: nome.endsWith('.ts') ? readFileSync(join(PASTA_DAS_FERRAMENTAS, nome), 'utf8') : '',
  }))

export const indiceEsperado = () => indiceDasFerramentas(gruposDaPasta(arquivosDaPasta()))

export const indiceGravado = () => readFileSync(INDICE_DAS_FERRAMENTAS, 'utf8')

if (import.meta.main) {
  writeFileSync(INDICE_DAS_FERRAMENTAS, indiceEsperado())
  console.log(`tools/index.ts: ${gruposDaPasta(arquivosDaPasta()).length} group(s)`)
}
