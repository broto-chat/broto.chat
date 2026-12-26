import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { OtherEmailInvite } from './OtherEmailInvite'

describe('invitation for another email', () => {
  const h = renderToStaticMarkup(
    <OtherEmailInvite email="caio@example.com" onSignOut={() => {}} onHome={() => {}} />,
  )
  test('label, title, invited email and both actions', () => {
    expect(h).toContain('>Invitation<')
    expect(h).toContain('This invitation is for another email')
    expect(h).toContain('It was sent to caio@example.com.')
    expect(h).toContain('Sign out')
    expect(h).toContain('Go to broto.chat')
  })
  test('uses the entry card of the other entry screens', () => {
    expect(h).toContain('entrada-simples')
    expect(h).toContain('entrada-cartao')
    expect(h).toContain('class="trio"')
  })
})
