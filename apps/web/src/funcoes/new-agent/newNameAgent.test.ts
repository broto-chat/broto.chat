import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// NovoAgente imports the store (window), so the test reads the source, as in regiaoViva.test (#671)
const source = readFileSync(join(import.meta.dir, 'NovoAgente.tsx'), 'utf8')

describe('New agent without a name (#715)', () => {
  test('Create agent is only dimmed while creating', () => {
    expect(source).toContain('disabled={ocupado}>')
    expect(source).not.toContain('disabled={ocupado || !nome.trim()}')
  })

  test('submitting without a name moves focus to the Name field and does not create', () => {
    const create = source.slice(source.indexOf('const cria = async'), source.indexOf('setOcupado(true)'))
    expect(create).toContain('if (!nome.trim())')
    expect(create).toContain('setFaltaNome(true)')
    expect(create).toContain('campoNome.current?.focus()')
    expect(create).toContain('return')
  })

  test('the field becomes invalid and linked to the message, which appears right below it', () => {
    expect(source).toContain('aria-invalid={faltaNome || undefined}')
    expect(source).toContain("aria-describedby={faltaNome ? 'novo-nome-erro' : undefined}")
    expect(source).toMatch(
      /<span id="novo-nome-erro" className="erro-texto pequeno" role="alert">\s*\{t\('newAgent.name.missing'\)\}\s*<\/span>/,
    )
    const field = source.indexOf('ref={campoNome}')
    const msg = source.indexOf('id="novo-nome-erro"')
    const suggestions = source.indexOf('className="sugestoes-nome"')
    expect(field).toBeGreaterThan(-1)
    expect(msg).toBeGreaterThan(field)
    expect(msg).toBeLessThan(suggestions)
  })

  test('the loose hint under the button is gone and typing a name clears the error', () => {
    expect(source.match(/newAgent\.name\.missing/g)?.length).toBe(1)
    expect(source).toContain('if (v.trim()) setFaltaNome(false)')
  })
})
