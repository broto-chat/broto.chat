import { describe, expect, test } from 'bun:test'
import { cameFromFork, check, checkCommit, coautores, inFormat, type PrCommit } from './pr-rules'

const CLAUDE = 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>'
const commit = (message: string, extra: Partial<PrCommit> = {}): PrCommit => ({
  sha: 'abcdef1234',
  autor: 'enrick-dev',
  pais: 1,
  mensagem: message,
  ...extra,
})
const pr = (
  o: { titulo?: string; corpo?: string; autor?: string; deFora?: boolean; commits?: PrCommit[] } = {},
) =>
  check({
    titulo: o.titulo ?? 'fix(motor): frictionless team',
    corpo: o.corpo ?? 'Closes #12',
    autor: o.autor ?? 'enrick-dev',
    deFora: o.deFora ?? false,
    commits: o.commits ?? [commit(`fix(motor): frictionless team\n\n${CLAUDE}`)],
  })

describe('PR rules', () => {
  test('format type(scope): what changed', () => {
    for (const t of [
      'fix(motor): something',
      'feat: something',
      'chore(deps)!: something',
      'ci(seguranca): x',
    ])
      expect(inFormat(t)).toBe(true)
    for (const t of [
      'Task waits for its own work (#655)',
      'fix:something',
      'feature(x): y',
      'fix(): y',
      'fix(a b): y',
    ])
      expect(inFormat(t)).toBe(false)
  })

  test('an up-to-date PR passes with no error or warning', () => {
    expect(pr()).toEqual({ erros: [], avisos: [] })
  })

  test('a commit without Claude as co-author, or with an agent as co-author, fails', () => {
    expect(checkCommit(commit('fix(x): y'))[0]).toContain('missing Co-Authored-By: Claude')
    const withAgent = checkCommit(commit(`fix(x): y\n\n${CLAUDE}\nCo-Authored-By: Lodi <lodi@broto.chat>`))
    expect(withAgent).toHaveLength(1)
    expect(withAgent[0]).toContain('co-author "Lodi" is not valid')
    expect(coautores(`a\n\nco-authored-by: Claude <x>\nCo-Authored-By: Dani <d>`)).toEqual([
      'Claude <x>',
      'Dani <d>',
    ])
  })

  test('a PR from a fork does not need the Claude co-author, and the other rules still apply', () => {
    const fromOutside = (message: string) => pr({ deFora: true, commits: [commit(message)] }).erros
    expect(fromOutside('fix(x): y')).toEqual([])
    expect(fromOutside(`fix(x): y\n\n${CLAUDE}`)).toEqual([])
    expect(fromOutside('fix(x): y\n\nCo-Authored-By: Lodi <lodi@broto.chat>')[0]).toContain(
      '"Lodi" is not valid',
    )
    expect(fromOutside('fixes some things')[0]).toContain('the commit title must be')
    expect(pr({ deFora: true, titulo: 'Fixes some things' }).erros[0]).toContain('PR title')
  })

  test('a fork is a different repository, or one that was deleted', () => {
    const base = { full_name: 'broto-chat/broto.chat' }
    expect(cameFromFork(base, { ...base })).toBe(false)
    expect(cameFromFork(base, { full_name: 'someone/broto.chat' })).toBe(true)
    expect(cameFromFork(base, null)).toBe(true)
  })

  test('a title outside the format, in the PR or in the commit, fails; a dash in the title too', () => {
    expect(pr({ titulo: 'App icon with the Broto peeking' }).erros[0]).toContain('PR title')
    expect(pr({ titulo: 'feat(apps): robust connectors — other account' }).erros[0]).toContain('dash')
    const r = pr({ commits: [commit(`fixes some things\n\n${CLAUDE}`)] })
    expect(r.erros).toHaveLength(1)
    expect(r.erros[0]).toContain('abcdef1 "fixes some things"')
  })

  test('merges and bots are left out', () => {
    expect(checkCommit(commit("Merge branch 'main' into x", { pais: 2 }))).toEqual([])
    expect(checkCommit(commit('chore(deps): Bump zod', { autor: 'dependabot[bot]' }))).toEqual([])
    expect(pr({ autor: 'app/dependabot', titulo: 'Bump zod', corpo: '', commits: [] })).toEqual({
      erros: [],
      avisos: [],
    })
  })

  test('a PR without a cited issue only warns', () => {
    const r = pr({ corpo: 'No issue.' })
    expect(r.erros).toEqual([])
    expect(r.avisos[0]).toContain('does not mention any issue')
  })
})
