import { describe, expect, test } from 'bun:test'
import { type CommitDoPr, coautores, confere, confereCommit, noFormato } from './regras-do-pr'

const CLAUDE = 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>'
const commit = (mensagem: string, extra: Partial<CommitDoPr> = {}): CommitDoPr => ({
  sha: 'abcdef1234',
  autor: 'enrick-dev',
  pais: 1,
  mensagem,
  ...extra,
})
const pr = (o: { titulo?: string; corpo?: string; autor?: string; commits?: CommitDoPr[] } = {}) =>
  confere({
    titulo: o.titulo ?? 'fix(motor): frictionless team',
    corpo: o.corpo ?? 'Closes #12',
    autor: o.autor ?? 'enrick-dev',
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
      expect(noFormato(t)).toBe(true)
    for (const t of [
      'Task waits for its own work (#655)',
      'fix:something',
      'feature(x): y',
      'fix(): y',
      'fix(a b): y',
    ])
      expect(noFormato(t)).toBe(false)
  })

  test('an up-to-date PR passes with no error or warning', () => {
    expect(pr()).toEqual({ erros: [], avisos: [] })
  })

  test('a commit without Claude as co-author, or with an agent as co-author, fails', () => {
    expect(confereCommit(commit('fix(x): y'))[0]).toContain('missing Co-Authored-By: Claude')
    const comAgente = confereCommit(commit(`fix(x): y\n\n${CLAUDE}\nCo-Authored-By: Lodi <lodi@broto.chat>`))
    expect(comAgente).toHaveLength(1)
    expect(comAgente[0]).toContain('co-author "Lodi" is not valid')
    expect(coautores(`a\n\nco-authored-by: Claude <x>\nCo-Authored-By: Dani <d>`)).toEqual([
      'Claude <x>',
      'Dani <d>',
    ])
  })

  test('a title outside the format, in the PR or in the commit, fails; a dash in the title too', () => {
    expect(pr({ titulo: 'App icon with the Broto peeking' }).erros[0]).toContain('PR title')
    expect(pr({ titulo: 'feat(apps): robust connectors — other account' }).erros[0]).toContain('dash')
    const r = pr({ commits: [commit(`fixes some things\n\n${CLAUDE}`)] })
    expect(r.erros).toHaveLength(1)
    expect(r.erros[0]).toContain('abcdef1 "fixes some things"')
  })

  test('merges and bots are left out', () => {
    expect(confereCommit(commit("Merge branch 'main' into x", { pais: 2 }))).toEqual([])
    expect(confereCommit(commit('chore(deps): Bump zod', { autor: 'dependabot[bot]' }))).toEqual([])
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
