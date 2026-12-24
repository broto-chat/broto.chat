import { describe, expect, test } from 'bun:test'
import { lePacote } from './time'
import { caminhoDoClaudeCode, frontmatter, nomeDoAgente, pacoteDoClaudeCode } from './timeClaudeCode'

const revisor = `---
name: code-reviewer
description: Reviews the diff before the PR
tools: Read, Grep, Bash
model: opus
---

You review the diff with an adversarial eye.`

describe('Claude Code team', () => {
  test('reads only what belongs to Claude Code', () => {
    expect(caminhoDoClaudeCode('.claude/agents/revisor.md')).toBe(true)
    expect(caminhoDoClaudeCode('app/.claude/skills/deploy/SKILL.md')).toBe(true)
    expect(caminhoDoClaudeCode('.claude/commands/git/commit.md')).toBe(true)
    expect(caminhoDoClaudeCode('CLAUDE.md')).toBe(true)
    expect(caminhoDoClaudeCode('docs/CLAUDE.md')).toBe(false)
    expect(caminhoDoClaudeCode('src/index.ts')).toBe(false)
    expect(caminhoDoClaudeCode('.env')).toBe(false)
    expect(caminhoDoClaudeCode('.claude/agents/a/b.md')).toBe(false)
    expect(caminhoDoClaudeCode('.claude/agents/.md')).toBe(false)
    expect(caminhoDoClaudeCode('.claude/skills/x/SKILL.md')).toBe(true)
    expect(caminhoDoClaudeCode('.claude/skills/SKILL.md')).toBe(false)
    expect(caminhoDoClaudeCode('.claude/skills/x/scripts/sobe.sh')).toBe(true)
    expect(caminhoDoClaudeCode('.claude/skills/x/logo.png')).toBe(false)
    expect(caminhoDoClaudeCode('.claude/skills/x/.env')).toBe(false)
    expect(caminhoDoClaudeCode('pacote/.claude/settings.json')).toBe(true)
    expect(caminhoDoClaudeCode('.mcp.json')).toBe(true)
    expect(caminhoDoClaudeCode('pacote/.mcp.json')).toBe(false)
  })

  test('a long or malicious path neither hangs nor passes', () => {
    const t0 = performance.now()
    expect(caminhoDoClaudeCode('/.claude/commands/'.repeat(5000))).toBe(false)
    expect(caminhoDoClaudeCode(`${'/.claude/commands/'.repeat(5000)}x.md`)).toBe(false)
    expect(caminhoDoClaudeCode(`.claude/commands/${'a/'.repeat(100)}x.md`)).toBe(true)
    expect(caminhoDoClaudeCode(`.claude/commands/${'a/'.repeat(200)}x.md`)).toBe(false)
    expect(performance.now() - t0).toBeLessThan(200)
  })

  test('a subagent becomes an agent, skill and command become a skill, CLAUDE.md becomes a brain', () => {
    const p = pacoteDoClaudeCode(
      [
        { caminho: '.claude/agents/code-reviewer.md', conteudo: revisor },
        { caminho: '.claude/agents/vazio.md', conteudo: '---\nname: x\n---\n' },
        {
          caminho: '.claude/skills/deploy/SKILL.md',
          conteudo: '---\nname: deploy\ndescription: Publica\n---\n\n1. Rode os testes.',
        },
        { caminho: '.claude/skills/deploy/scripts/sobe.sh', conteudo: 'echo sobe' },
        { caminho: '.claude/skills/deploy/logo.png', conteudo: 'png' },
        {
          caminho: '.claude/commands/git/commit.md',
          conteudo: '---\ndescription: Faz o commit\n---\nEscreva a mensagem para $ARGUMENTS.',
        },
        { caminho: 'CLAUDE.md', conteudo: '# Regras\nUse bun.' },
        { caminho: '.mcp.json', conteudo: '{"mcpServers":{"linear":{},"sentry":{}}}' },
        { caminho: 'src/segredo.ts', conteudo: 'nunca lido' },
      ],
      { ref: 'github.com/time/app', nome: 'time/app' },
    )
    expect(p.agentes).toEqual([
      {
        chave: '.claude/agents/code-reviewer.md',
        nome: 'Code reviewer',
        funcao: 'Reviews the diff before the PR',
        instrucoes: 'You review the diff with an adversarial eye.',
        habilidades: [],
        acessos: { comandos: 'escrever', arquivos: 'ler', web: 'nenhum' },
        modelo: 'opus',
      },
    ])
    expect(p.habilidades.map((h) => h.chave)).toEqual([
      '.claude/commands/git/commit.md',
      '.claude/skills/deploy/SKILL.md',
    ])
    expect(p.habilidades[0]?.markdown).toContain('name: git-commit')
    expect(p.habilidades[1]?.anexos).toEqual([{ caminho: 'scripts/sobe.sh', conteudo: 'echo sobe' }])
    expect(p.habilidades[0]?.anexos).toBeUndefined()
    expect(p.habilidades[0]?.markdown).toContain('(o que a pessoa pediu)')
    expect(p.memorias[0]?.texto).toContain('Use bun.')
    expect(p.memorias[0]?.sempre).toBe(true)
    expect(p.deFora.map((d) => d.tipo).sort()).toEqual(['app', 'modelo'])
    // o pacote passa pela leitura de qualquer time
    const lido = lePacote(JSON.parse(JSON.stringify(p)))
    expect(lido.ok && lido.pacote.agentes.length).toBe(1)
    expect(lido.ok && lido.pacote.memorias[0]?.sempre).toBe(true)
  })

  test('frontmatter and names', () => {
    expect(frontmatter('sem cabeçalho').corpo).toBe('sem cabeçalho')
    expect(frontmatter('---\nname: "a b"\n---\ncorpo').campos.name).toBe('a b')
    expect(nomeDoAgente('qa_tester')).toBe('Qa tester')
  })
})
