import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { ButtonWithPointer, busyAgent, CardWithPointer } from './CardWithPointer'

describe('agent card with pointer', () => {
  test('thinking or working is busy; the rest is not', () => {
    expect(busyAgent('thinking')).toBe(true)
    expect(busyAgent('working')).toBe(true)
    expect(busyAgent('idle')).toBe(false)
    expect(busyAgent('sleeping')).toBe(false)
    expect(busyAgent(undefined)).toBe(false)
  })

  test('keeps the card class and content', () => {
    const h = renderToStaticMarkup(
      <CardWithPointer agente={{ id: 'a1', estado: 'idle' }} className="te-linha marcada">
        <span>Bia</span>
      </CardWithPointer>,
    )
    expect(h).toBe('<div class="te-linha marcada"><span>Bia</span></div>')
  })

  test('a card that is a button stays a button', () => {
    const h = renderToStaticMarkup(
      <ButtonWithPointer agente={{ id: 'a1' }} className="tm-cartao" onClick={() => {}}>
        <span>Bia</span>
      </ButtonWithPointer>,
    )
    expect(h).toBe('<button type="button" class="tm-cartao"><span>Bia</span></button>')
  })

  test('wired into the Team gallery, list, the agent panel and the conversation opening', () => {
    const read = (f: string) => readFileSync(join(import.meta.dir, f), 'utf8')
    expect(read('../functions/team/Galeria.tsx')).toMatch(/<ButtonWithPointer\s[^>]*agente=\{a\}/)
    expect(read('../functions/team/List.tsx')).toMatch(
      /<CardWithPointer\s+agente=\{a\}\s+rapido=\{false\}\s+className=\{`te-linha/,
    )
    expect(read('../functions/conversation/AgentPanel.tsx')).toContain(
      '<CardWithPointer agente={agent} className="painel-quem">',
    )
    expect(read('../functions/conversation/EmptyConversation.tsx')).toContain(
      '<CardWithPointer agente={agente} className="vazio-agente">',
    )
  })
})
