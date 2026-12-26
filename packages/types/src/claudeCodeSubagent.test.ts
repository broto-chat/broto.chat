import { describe, expect, test } from 'bun:test'
import { accessSummary, packageAccesses, subagentAccesses, subagentModel } from './claudeCodeSubagent'

describe('Claude Code subagent', () => {
  test('a package written with the old group ids is read with the new ones', () => {
    expect(packageAccesses({ comandos: 'escrever', arquivos: 'ler', web: 'nenhum' })).toEqual({
      commands: 'write',
      files: 'read',
      web: 'none',
    })
    expect(packageAccesses({ arquivos: 'ler', files: 'write' })).toEqual({ files: 'write' })
  })

  test('tools become accesses here', () => {
    expect(subagentAccesses('Read, Grep, Glob').acessos).toEqual({
      commands: 'none',
      files: 'read',
      web: 'none',
    })
    expect(subagentAccesses('Bash, Edit, WebFetch').acessos).toEqual({
      commands: 'write',
      files: 'write',
      web: 'read',
    })
    expect(subagentAccesses(undefined).acessos).toEqual({
      commands: 'write',
      files: 'write',
      web: 'read',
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
    expect(packageAccesses({ commands: 'write', management: 'write', vault: 'write', web: 'tudo' })).toEqual({
      commands: 'write',
    })
    expect(accessSummary({ commands: 'none', files: 'read', web: 'read' })).toBe(
      'sem terminal, arquivos para ler, internet para ler',
    )
  })
})
