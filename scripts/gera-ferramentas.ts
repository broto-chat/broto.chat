import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const PASTA_DAS_FERRAMENTAS = join(import.meta.dir, '..', 'packages', 'motor', 'src', 'ferramentas')
export const INDICE_DAS_FERRAMENTAS = join(PASTA_DAS_FERRAMENTAS, 'indice.ts')

const FORA_DA_LISTA = new Set(['indice.ts'])

export function ordemDoArquivo(conteudo: string): number | null {
  const m = /^export const ORDEM = (\d+)$/m.exec(conteudo)
  return m ? Number(m[1]) : null
}

export function gruposDaPasta(arquivos: { nome: string; conteudo: string }[]) {
  return arquivos
    .filter(
      (a) =>
        /^[a-z][A-Za-z0-9]*\.ts$/.test(a.nome) && !FORA_DA_LISTA.has(a.nome) && !a.nome.startsWith('comum'),
    )
    .map((a) => {
      const ordem = ordemDoArquivo(a.conteudo)
      if (ordem === null) throw new Error(`ferramentas/${a.nome} does not export ORDEM`)
      return { grupo: a.nome.slice(0, -'.ts'.length), ordem }
    })
    .sort((a, b) => a.ordem - b.ordem || a.grupo.localeCompare(b.grupo))
    .map((a) => a.grupo)
}

const LARGURA_DO_BIOME = 110

function listaDosGrupos(grupos: string[]) {
  const umaLinha = `export const GRUPOS: readonly (readonly Ferramenta[])[] = [${grupos.join(', ')}]`
  if (umaLinha.length <= LARGURA_DO_BIOME) return umaLinha
  return [
    'export const GRUPOS: readonly (readonly Ferramenta[])[] = [',
    ...grupos.map((g) => `  ${g},`),
    ']',
  ].join('\n')
}

export function indiceDasFerramentas(grupos: string[]) {
  const imports = [
    ...grupos.map((g) => ({ de: g, linha: `import { ferramentas as ${g} } from './${g}'` })),
    { de: 'comum', linha: "import type { Ferramenta } from './comum'" },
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
  console.log(`ferramentas/indice.ts: ${gruposDaPasta(arquivosDaPasta()).length} group(s)`)
}
