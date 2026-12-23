import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// NovoAgente imports the store (window), so the test reads the source, as in regiaoViva.test (#671)
const fonte = readFileSync(join(import.meta.dir, 'NovoAgente.tsx'), 'utf8')

describe('New agent without a name (#715)', () => {
  test('Create agent is only dimmed while creating', () => {
    expect(fonte).toContain('disabled={ocupado}>')
    expect(fonte).not.toContain('disabled={ocupado || !nome.trim()}')
  })

  test('submitting without a name moves focus to the Name field and does not create', () => {
    const cria = fonte.slice(fonte.indexOf('const cria = async'), fonte.indexOf('setOcupado(true)'))
    expect(cria).toContain('if (!nome.trim())')
    expect(cria).toContain('setFaltaNome(true)')
    expect(cria).toContain('campoNome.current?.focus()')
    expect(cria).toContain('return')
  })

  test('the field becomes invalid and linked to the message, which appears right below it', () => {
    expect(fonte).toContain('aria-invalid={faltaNome || undefined}')
    expect(fonte).toContain("aria-describedby={faltaNome ? 'novo-nome-erro' : undefined}")
    expect(fonte).toMatch(
      /<span id="novo-nome-erro" className="erro-texto pequeno" role="alert">\s*\{t\('newAgent.name.missing'\)\}\s*<\/span>/,
    )
    const campo = fonte.indexOf('ref={campoNome}')
    const msg = fonte.indexOf('id="novo-nome-erro"')
    const sugestoes = fonte.indexOf('className="sugestoes-nome"')
    expect(campo).toBeGreaterThan(-1)
    expect(msg).toBeGreaterThan(campo)
    expect(msg).toBeLessThan(sugestoes)
  })

  test('the loose hint under the button is gone and typing a name clears the error', () => {
    expect(fonte.match(/newAgent\.name\.missing/g)?.length).toBe(1)
    expect(fonte).toContain('if (v.trim()) setFaltaNome(false)')
  })
})
