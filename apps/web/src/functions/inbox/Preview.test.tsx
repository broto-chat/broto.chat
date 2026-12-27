import { describe, expect, test } from 'bun:test'

const browser = globalThis as unknown as { window?: unknown }
const before = browser.window
browser.window = { addEventListener() {} }
const { Decision, Preview } = await import('./Preview')
if (before === undefined) delete browser.window
else browser.window = before

const request = (id: string, version = 1) => ({ id, versao: version, ferramenta: 'cofre_pedir' })

describe('decision in the inbox preview', () => {
  test('each request gets its own form', () => {
    expect(Decision({ request: request('one') }).key).toBe('one')
    expect(Decision({ request: request('two') }).key).toBe('two')
  })

  test('an update to the same request keeps the form', () => {
    expect(Decision({ request: request('one', 2) }).key).toBe(Decision({ request: request('one') }).key)
  })
})

describe('switching between two questions', () => {
  const nothing = () => {}
  const preview = (key: string, title = 'Which one?') =>
    Preview({
      item: { chave: key, titulo: title } as Parameters<typeof Preview>[0]['item'],
      selecionando: false,
      onOpen: nothing,
      onArchive: nothing,
    })

  test('the whole preview starts over, so the text of one never shows in the other', () => {
    expect(preview('ap:one').key).toBe('ap:one')
    expect(preview('ap:two').key).toBe('ap:two')
  })

  test('an update to the open question keeps what was typed', () => {
    expect(preview('ap:one', 'Which one now?').key).toBe(preview('ap:one').key)
  })
})
