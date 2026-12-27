import type { ContractRule } from './contract'
import { globs, type InitialContractLanguage, TESTS } from './initialContract'

export const PACK_IDS = ['file-size', 'react'] as const

export type PackId = (typeof PACK_IDS)[number]

export interface RulePack {
  id: PackId
  byDefault: boolean
  rule: ContractRule
}

export interface Stack {
  linguagens: InitialContractLanguage[]
  react: boolean
}

const fileSize = (languages: InitialContractLanguage[]): RulePack => ({
  id: 'file-size',
  byDefault: true,
  rule: {
    id: 'large-file',
    type: 'lines',
    limit: 800,
    files: [...globs(languages), ...TESTS],
    message:
      'A file over 800 lines becomes a collision between agents and wasted context. Do not let it grow: new work goes to its own file, in its own domain. An old big file only shrinks; a new file is born under the limit.',
    examples: { matches: [801, 1500], nonMatches: [800, 12] },
  },
})

const react = (languages: InitialContractLanguage[]): RulePack => ({
  id: 'react',
  byDefault: false,
  rule: {
    id: 'no-use-effect',
    pattern: 'use(Layout)?Effect\\(',
    files: [...globs(languages), ':!*hooks/*', ...TESTS],
    message:
      'No loose useEffect in components. An effect lives in a custom hook in a hooks/ folder, named for what it does (useUser, useOnResize) and with a test. Server data: the data hook or library the project already uses. State that copies a prop: compute it in render, or reset it with a key.',
    examples: {
      matches: ['useEffect(() => {', 'React.useLayoutEffect(() => {'],
      nonMatches: ['useUser(id)', "import { useEffect } from 'react'"],
    },
  },
})

export function usesReact(packageJson: string): boolean {
  try {
    const pkg = JSON.parse(packageJson) as Record<string, unknown>
    return ['dependencies', 'devDependencies', 'peerDependencies'].some((k) => {
      const deps = pkg[k]
      return !!deps && typeof deps === 'object' && 'react' in deps
    })
  } catch {
    return false
  }
}

export function packsFor(stack: Stack): RulePack[] {
  const js = stack.linguagens.filter((l) => l === 'ts' || l === 'js')
  return [
    ...(stack.linguagens.length ? [fileSize(stack.linguagens)] : []),
    ...(stack.react && js.length ? [react(js)] : []),
  ]
}
