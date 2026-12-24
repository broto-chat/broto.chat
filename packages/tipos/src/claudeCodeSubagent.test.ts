import { describe, expect, test } from 'bun:test'
import {
  acessosDoPacote,
  acessosDoSubagente,
  modeloDoSubagente,
  resumoDosAcessos,
} from './subagenteDoClaudeCode'

describe('Claude Code subagent', () => {
  test('tools become accesses here', () => {
    expect(acessosDoSubagente('Read, Grep, Glob').acessos).toEqual({
      comandos: 'nenhum',
      arquivos: 'ler',
      web: 'nenhum',
    })
    expect(acessosDoSubagente('Bash, Edit, WebFetch').acessos).toEqual({
      comandos: 'escrever',
      arquivos: 'escrever',
      web: 'ler',
    })
    expect(acessosDoSubagente(undefined).acessos).toEqual({
      comandos: 'escrever',
      arquivos: 'escrever',
      web: 'ler',
    })
    const comApps = acessosDoSubagente(
      'Read, mcp__sentry__list_issues, mcp__github__get_pr, Esquisita, TodoWrite',
    )
    expect(comApps.apps).toEqual(['sentry', 'github'])
    expect(comApps.semEquivalente).toEqual(['Esquisita'])
  })

  test('the model only comes for Claude Code or Anthropic', () => {
    expect(modeloDoSubagente('sonnet', 'claude-code')).toBe('sonnet')
    expect(modeloDoSubagente('opus', 'anthropic')).toBe('claude-opus-5-5')
    expect(modeloDoSubagente('claude-haiku-5-5', 'anthropic')).toBe('claude-haiku-5-5')
    expect(modeloDoSubagente('inherit', 'claude-code')).toBeNull()
    expect(modeloDoSubagente('sonnet', 'openai')).toBeNull()
    expect(modeloDoSubagente('gpt-qualquer', 'claude-code')).toBeNull()
  })

  test('a single bundle brings terminal, files and internet', () => {
    expect(
      acessosDoPacote({ comandos: 'escrever', gestao: 'escrever', cofre: 'escrever', web: 'tudo' }),
    ).toEqual({
      comandos: 'escrever',
    })
    expect(resumoDosAcessos({ comandos: 'nenhum', arquivos: 'ler', web: 'ler' })).toBe(
      'sem terminal, arquivos para ler, internet para ler',
    )
  })
})
