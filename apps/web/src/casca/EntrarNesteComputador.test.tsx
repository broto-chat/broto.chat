import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { BotaoEntrarNesteComputador, EntrarNesteComputador, pedeBilhete } from './EntrarNesteComputador'

describe('sign in on this computer', () => {
  test('button with text', () => {
    const h = renderToStaticMarkup(<BotaoEntrarNesteComputador ocupado={false} erro="" aoClicar={() => {}} />)
    expect(h).toContain('Sign in on this computer')
    expect(h).not.toContain('role="alert"')
  })
  test('busy disables and the error is announced', () => {
    const h = renderToStaticMarkup(
      <BotaoEntrarNesteComputador ocupado erro="Invalid or expired ticket." aoClicar={() => {}} />,
    )
    expect(h).toContain('Signing in…')
    expect(h).toContain('disabled')
    expect(h).toContain('role="alert"')
  })
  test('without the flag or outside the app, nothing shows', () => {
    expect(pedeBilhete).toBeDefined()
    expect(renderToStaticMarkup(<EntrarNesteComputador aoEntrar={() => {}} />)).toBe('')
  })
})
