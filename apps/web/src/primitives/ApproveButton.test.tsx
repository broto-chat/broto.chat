import { describe, expect, test } from 'bun:test'
import '../common/i18n'
import { renderToStaticMarkup } from 'react-dom/server'
import { ApproveButton, decidedText } from './ApproveButton'
import { baseHour } from './base'

/** Only the visible label (the others stay hidden to keep the width). */
const visible = (h: string) => [...h.matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]).filter(Boolean)

describe('BotaoAprovar', () => {
  test('reversible action: normal Approve button', () => {
    const h = renderToStaticMarkup(<ApproveButton onApprove={() => {}} />)
    expect(visible(h)).toEqual(['Approve'])
    expect(h).not.toContain('Hold')
  })
  test('irreversible action: asks to hold and explains', () => {
    const h = renderToStaticMarkup(<ApproveButton irreversible onApprove={() => {}} />)
    expect(visible(h)).toContain('Hold to approve')
    expect(h).toContain('This can&#x27;t be undone')
    expect(h).toContain('aria-describedby')
  })
  test('sending: full fill, busy, without losing focus', () => {
    for (const irreversible of [false, true]) {
      const h = renderToStaticMarkup(
        <ApproveButton irreversible={irreversible} state="enviando" onApprove={() => {}} />,
      )
      expect(visible(h)).toContain('Approving…')
      expect(h).toContain('aria-busy="true"')
      expect(h).toContain('aria-disabled="true"')
      expect(h).not.toContain('disabled=""')
    }
    const h = renderToStaticMarkup(<ApproveButton irreversible state="enviando" onApprove={() => {}} />)
    expect(h).toContain('enviando')
  })
  test('stable width: the labels of all states are in the button', () => {
    const h = renderToStaticMarkup(<ApproveButton irreversible onApprove={() => {}} />)
    for (const r of ['Hold to approve', 'Hold…', 'Approving…']) expect(h).toContain(r)
    expect(h.match(/botao-rotulo-oculto/g)?.length).toBe(2)
  })
  test('another verb becomes a gerund', () => {
    const h = renderToStaticMarkup(
      <ApproveButton state="enviando" onApprove={() => {}}>
        Allow
      </ApproveButton>,
    )
    expect(visible(h)).toContain('Allowing…')
  })
  test('error: fixed sentence in an alert, button active', () => {
    const h = renderToStaticMarkup(<ApproveButton irreversible state="erro" onApprove={() => {}} />)
    expect(h).toContain('role="alert"')
    expect(h).toContain('Couldn&#x27;t approve. Hold again to retry.')
    expect(h).not.toContain('disabled')
    const id = /id="([^"]+)"[^>]*role="alert"/.exec(h)?.[1]
    expect(id).toBeTruthy()
    expect(h).toMatch(new RegExp(`aria-describedby="[^"]*${id}`))
  })
  test('error on a reversible action: asks to tap again', () => {
    const h = renderToStaticMarkup(<ApproveButton state="erro" onApprove={() => {}} />)
    expect(h).toContain('Couldn&#x27;t approve. Tap again to retry.')
  })
  test('already decided: disabled, with who decided', () => {
    const h = renderToStaticMarkup(
      <ApproveButton irreversible state="decidido" decidiu={{ nome: 'Ana' }} onApprove={() => {}} />,
    )
    expect(h).toContain('Already decided by Ana')
    expect(h).toContain('aria-disabled="true"')
    expect(h).not.toContain('disabled=""')
    expect(h).toContain('role="status"')
    expect(h).toContain('botao-decidido')
    expect(h).not.toContain('Hold to')
    expect(h).not.toContain('<svg')
  })
  test('already decided: icon follows the result', () => {
    const ok = renderToStaticMarkup(
      <ApproveButton
        state="decidido"
        decidiu={{ porVoce: true, resultado: 'approved' }}
        onApprove={() => {}}
      />,
    )
    const x = renderToStaticMarkup(
      <ApproveButton
        state="decidido"
        decidiu={{ porVoce: true, resultado: 'declined' }}
        onApprove={() => {}}
      />,
    )
    expect(ok).toContain('m5 12 5 5')
    expect(x).toContain('M6 6l12 12')
    expect(x).toContain('Refused by you')
  })
  test('already-decided text', () => {
    expect(decidedText()).toBe('Already decided')
    expect(decidedText({ porVoce: true })).toBe('Approved by you')
    expect(decidedText({ porVoce: true, resultado: 'declined' })).toBe('Refused by you')
    expect(decidedText({ nome: 'Ana' })).toBe('Already decided by Ana')
    const at = new Date(2026, 11, 11, 21, 40).getTime()
    expect(decidedText({ nome: 'Ana', em: at })).toBe(`Already decided by Ana, at ${baseHour(at)}`)
  })
  test('without state: no error and no lock', () => {
    const h = renderToStaticMarkup(<ApproveButton irreversible onApprove={() => {}} />)
    expect(h).not.toContain('role="alert"')
    expect(h).not.toContain('disabled')
    expect(h).not.toContain('aria-busy')
  })
})
