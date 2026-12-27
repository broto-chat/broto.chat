import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { requestTicket, SignInOnThisComputer, SignInOnThisComputerButton } from './SignInOnThisComputer'

describe('sign in on this computer', () => {
  test('button with text', () => {
    const h = renderToStaticMarkup(<SignInOnThisComputerButton busy={false} error="" onClick={() => {}} />)
    expect(h).toContain('Sign in on this computer')
    expect(h).not.toContain('role="alert"')
  })
  test('busy disables and the error is announced', () => {
    const h = renderToStaticMarkup(
      <SignInOnThisComputerButton busy error="Invalid or expired ticket." onClick={() => {}} />,
    )
    expect(h).toContain('Signing in…')
    expect(h).toContain('disabled')
    expect(h).toContain('role="alert"')
  })
  test('without the flag or outside the app, nothing shows', () => {
    expect(requestTicket).toBeDefined()
    expect(renderToStaticMarkup(<SignInOnThisComputer onSignIn={() => {}} />)).toBe('')
  })
})
