import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const TOOL_FOLDER = join(import.meta.dir, '..', 'packages', 'engine', 'src', 'tools')
export const TOOL_INDEX = join(TOOL_FOLDER, 'index.ts')

const OUTSIDE_THE_LIST = new Set(['index.ts'])

export function fileOrder(content: string): number | null {
  const m = /^export const [A-Z0-9_]+_ORDER = (\d+)$/m.exec(content)
  return m ? Number(m[1]) : null
}

export function folderGroups(files: { nome: string; conteudo: string }[]) {
  return files
    .filter(
      (a) =>
        /^[a-z][A-Za-z0-9]*\.ts$/.test(a.nome) &&
        !OUTSIDE_THE_LIST.has(a.nome) &&
        !a.nome.startsWith('common'),
    )
    .map((a) => {
      const order = fileOrder(a.conteudo)
      if (order === null) throw new Error(`tools/${a.nome} does not export an ORDER`)
      return { grupo: a.nome.slice(0, -'.ts'.length), ordem: order }
    })
    .sort((a, b) => a.ordem - b.ordem || a.grupo.localeCompare(b.grupo))
    .map((a) => a.grupo)
}

const BIOME_WIDTH = 110

function groupList(groups: string[]) {
  const singleLine = `export const GROUPS: readonly (readonly Tool[])[] = [${groups.join(', ')}]`
  if (singleLine.length <= BIOME_WIDTH) return singleLine
  return ['export const GROUPS: readonly (readonly Tool[])[] = [', ...groups.map((g) => `  ${g},`), ']'].join(
    '\n',
  )
}

export function toolIndex(groups: string[]) {
  const imports = [
    ...groups.map((g) => ({ de: g, linha: `import { ${g}Tools as ${g} } from './${g}'` })),
    { de: 'common', linha: "import type { Tool } from './common'" },
  ].sort((a, b) => (a.de < b.de ? -1 : 1))
  return [...imports.map((i) => i.linha), '', groupList(groups), ''].join('\n')
}

const folderFiles = () =>
  readdirSync(TOOL_FOLDER).map((name) => ({
    nome: name,
    conteudo: name.endsWith('.ts') ? readFileSync(join(TOOL_FOLDER, name), 'utf8') : '',
  }))

export const generateToolsExpectedIndex = () => toolIndex(folderGroups(folderFiles()))

export const generateToolsRecordedIndex = () => readFileSync(TOOL_INDEX, 'utf8')

if (import.meta.main) {
  writeFileSync(TOOL_INDEX, generateToolsExpectedIndex())
  console.log(`tools/index.ts: ${folderGroups(folderFiles()).length} group(s)`)
}
