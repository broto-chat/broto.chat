import { describe, expect, test } from 'bun:test'
import { accessSummary, packageAccesses, subagentAccesses, subagentModel } from './claudeCodeSubagent'

describe('Claude Code subagent', () => {
  test('tools become accesses here', () => {
    expect(subagentAccesses('Read, Grep, Glob').acessos).toEqual({
      comandos: 'nenhum',
      arquivos: 'ler',
      web: 'nenhum',
    })
    expect(subagentAccesses('Bash, Edit, WebFetch').acessos).toEqual({
      comandos: 'escrever',
      arquivos: 'escrever',
      web: 'ler',
    })
    expect(subagentAccesses(undefined).acessos).toEqual({
      comandos: 'escrever',
      arquivos: 'escrever',
      web: 'ler',
    })
    const withApps = subagentAccesses(
      'Read, mcp__sentry__list_issues, mcp__github__get_pr, Esquisita, TodoWrite',
    )
    expect(withApps.apps).toEqual(['sentry', 'github'])
    expect(withApps.semEquivalente).toEqual(['Esquisita'])
  })

  test('the model only comes for Claude Code or Anthropic', () => {
    expect(subagentModel('sonnet', 'claude-code')).toBe('sonnet')
    expect(subagentModel('opus', 'anthropic')).toBe('claude-opus-5-5')
    expect(subagentModel('claude-haiku-5-5', 'anthropic')).toBe('claude-haiku-5-5')
    expect(subagentModel('inherit', 'claude-code')).toBeNull()
    expect(subagentModel('sonnet', 'openai')).toBeNull()
    expect(subagentModel('gpt-qualquer', 'claude-code')).toBeNull()
  })

  test('a single bundle brings terminal, files and internet', () => {
    expect(
      packageAccesses({ comandos: 'escrever', gestao: 'escrever', cofre: 'escrever', web: 'tudo' }),
    ).toEqual({
      comandos: 'escrever',
    })
    expect(accessSummary({ comandos: 'nenhum', arquivos: 'ler', web: 'ler' })).toBe(
      'sem terminal, arquivos para ler, internet para ler',
    )
  })
})
