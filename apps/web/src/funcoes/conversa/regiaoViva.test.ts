import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The Conversation imports the store (window), so the test reads the source, as in CartaoComPonteiro.test (#671)
const fonte = readFileSync(join(import.meta.dir, 'Conversa.tsx'), 'utf8')

describe('live region of the Conversation (#671, #690)', () => {
  test('the message list is neither a live region nor a log, to avoid announcing twice', () => {
    expect(fonte).not.toContain('aria-live')
    expect(fonte).not.toContain('role="log"')
    expect(fonte).toMatch(/<section\s+className="linha-tempo"/)
  })

  test('there is a single hidden status region that says what arrived', () => {
    const regioes = fonte.match(/<output className="so-leitor">/g) ?? []
    expect(regioes.length).toBe(1)
    expect(fonte).toContain('<output className="so-leitor">{anunciado}</output>')
  })

  test('changed message (streaming, edit, tool) is not announced', () => {
    const alterada = fonte.slice(fonte.indexOf("a.tipo === 'mensagem-alterada'"))
    const bloco = alterada.slice(0, alterada.indexOf("a.tipo === 'aprovacao'"))
    expect(bloco).not.toContain('anuncia(')
  })

  test('each new message is announced only once', () => {
    expect(fonte).toContain('!anunciadas.has(m.id)')
  })
})
