import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const FUNCTION_FOLDER = join(import.meta.dir, '..', 'apps', 'web', 'src', 'functions')
export const FUNCTION_INDEX = join(FUNCTION_FOLDER, 'index.ts')

export const importName = (folder: string) => folder.replace(/-([a-z])/g, (_, l: string) => l.toUpperCase())

export function foldersWithRoute(folders: { nome: string; temRota: boolean }[]) {
  return folders
    .filter((p) => /^[a-z][a-z0-9-]*$/.test(p.nome) && p.temRota)
    .map((p) => p.nome)
    .sort()
}

export function functionIndex(folders: string[]) {
  const names = folders.map(importName)
  const line = `export const FUNCTIONS: AppFunction[] = [${names.join(', ')}]`
  const list =
    line.length <= 110
      ? [line]
      : ['export const FUNCTIONS: AppFunction[] = [', ...names.map((n) => `  ${n},`), ']']
  const imports = [
    { de: './appFunction', linha: "import type { AppFunction } from './appFunction'" },
    ...folders.map((p) => ({
      de: `./${p}/route`,
      linha: `import { appFunction as ${importName(p)} } from './${p}/route'`,
    })),
  ].sort((a, b) => (a.de < b.de ? -1 : a.de > b.de ? 1 : 0))
  return [...imports.map((i) => i.linha), '', ...list, ''].join('\n')
}

const readFolders = () =>
  readdirSync(FUNCTION_FOLDER)
    .filter((n) => statSync(join(FUNCTION_FOLDER, n)).isDirectory())
    .map((name) => ({ nome: name, temRota: readdirSync(join(FUNCTION_FOLDER, name)).includes('route.tsx') }))

export const functionFolders = () => foldersWithRoute(readFolders())

export const generateFunctionsExpectedIndex = () => functionIndex(functionFolders())

export const generateFunctionsRecordedIndex = () => readFileSync(FUNCTION_INDEX, 'utf8')

if (import.meta.main) {
  writeFileSync(FUNCTION_INDEX, generateFunctionsExpectedIndex())
  console.log(`functions/index.ts: ${functionFolders().length} function(s)`)
}
