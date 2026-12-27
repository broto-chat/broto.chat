import type { DefaultRule } from './contract'
import moldes from './initialContract.json'

export type InitialContractLanguage = 'ts' | 'js' | 'py' | 'rb' | 'go' | 'braces'

const EXTENSIONS: Record<InitialContractLanguage, string[]> = {
  ts: ['ts', 'tsx', 'mts', 'cts'],
  js: ['js', 'jsx', 'mjs', 'cjs'],
  py: ['py'],
  rb: ['rb'],
  go: ['go'],
  braces: ['rs', 'java', 'kt', 'swift', 'cs', 'c', 'h', 'cc', 'cpp', 'hpp', 'scala', 'dart', 'php'],
}

const LANGUAGES = Object.keys(EXTENSIONS) as InitialContractLanguage[]

export const EXTENSIONS_COMMAND =
  "git ls-files --cached --others --exclude-standard | awk -F. 'NF > 1 { print $NF }' | sort -u"

export function projectLanguages(output: string): InitialContractLanguage[] {
  const seen = new Set(output.split('\n').map((l) => l.trim().toLowerCase()))
  return LANGUAGES.filter((l) => EXTENSIONS[l].some((e) => seen.has(e)))
}

export const TESTS = [':!*.test.*', ':!*.spec.*', ':!*_test.*', ':!test_*.py', ':!*.min.js']

export const globs = (ls: InitialContractLanguage[]) => ls.flatMap((l) => EXTENSIONS[l].map((e) => `*.${e}`))

interface Template {
  rule: Omit<DefaultRule, 'files'>
  languages: InitialContractLanguage[]
  withoutTests: boolean
  outside?: string[]
}

export function initialRules(languages: InitialContractLanguage[]): DefaultRule[] {
  const out: DefaultRule[] = []
  for (const m of moldes as Template[]) {
    const fromHere = m.languages.filter((l) => languages.includes(l))
    if (!fromHere.length) continue
    out.push({
      ...m.rule,
      files: [...globs(fromHere), ...(m.withoutTests ? TESTS : []), ...(m.outside ?? [])],
    })
  }
  return out
}
