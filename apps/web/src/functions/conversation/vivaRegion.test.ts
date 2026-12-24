import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The Conversation imports the store (window), so the test reads the source, as in CartaoComPonteiro.test (#671)
const source = readFileSync(join(import.meta.dir, 'Conversation.tsx'), 'utf8')

describe('live region of the Conversation (#671, #690)', () => {
  test('the message list is neither a live region nor a log, to avoid announcing twice', () => {
    expect(source).not.toContain('aria-live')
    expect(source).not.toContain('role="log"')
    expect(source).toMatch(/<section\s+className="linha-tempo"/)
  })

  test('there is a single hidden status region that says what arrived', () => {
    const regions = source.match(/<output className="so-leitor">/g) ?? []
    expect(regions.length).toBe(1)
    expect(source).toContain('<output className="so-leitor">{announced}</output>')
  })

  test('changed message (streaming, edit, tool) is not announced', () => {
    const changed = source.slice(source.indexOf("a.tipo === 'mensagem-alterada'"))
    const block = changed.slice(0, changed.indexOf("a.tipo === 'aprovacao'"))
    expect(block).not.toContain('announce(')
  })

  test('each new message is announced only once', () => {
    expect(source).toContain('!anunciadas.has(m.id)')
  })
})
