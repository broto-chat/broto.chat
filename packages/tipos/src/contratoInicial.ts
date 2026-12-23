import type { RegraDePadrao } from './contrato'
import moldes from './contratoInicial.json'

export type Linguagem = 'ts' | 'js' | 'py' | 'rb' | 'go' | 'chaves'

const EXTENSOES: Record<Linguagem, string[]> = {
  ts: ['ts', 'tsx', 'mts', 'cts'],
  js: ['js', 'jsx', 'mjs', 'cjs'],
  py: ['py'],
  rb: ['rb'],
  go: ['go'],
  chaves: ['rs', 'java', 'kt', 'swift', 'cs', 'c', 'h', 'cc', 'cpp', 'hpp', 'scala', 'dart', 'php'],
}

const LINGUAGENS = Object.keys(EXTENSOES) as Linguagem[]

export const COMANDO_DAS_EXTENSOES =
  "git ls-files --cached --others --exclude-standard | awk -F. 'NF > 1 { print $NF }' | sort -u"

export function linguagensDoProjeto(saida: string): Linguagem[] {
  const vistas = new Set(saida.split('\n').map((l) => l.trim().toLowerCase()))
  return LINGUAGENS.filter((l) => EXTENSOES[l].some((e) => vistas.has(e)))
}

export const TESTES = [':!*.test.*', ':!*.spec.*', ':!*_test.*', ':!test_*.py', ':!*.min.js']

export const globs = (ls: Linguagem[]) => ls.flatMap((l) => EXTENSOES[l].map((e) => `*.${e}`))

interface Molde {
  regra: Omit<RegraDePadrao, 'arquivos'>
  linguagens: Linguagem[]
  semTestes: boolean
  fora?: string[]
}

export function regrasIniciais(linguagens: Linguagem[]): RegraDePadrao[] {
  const out: RegraDePadrao[] = []
  for (const m of moldes as Molde[]) {
    const daqui = m.linguagens.filter((l) => linguagens.includes(l))
    if (!daqui.length) continue
    out.push({
      ...m.regra,
      arquivos: [...globs(daqui), ...(m.semTestes ? TESTES : []), ...(m.fora ?? [])],
    })
  }
  return out
}
