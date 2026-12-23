import { describe, expect, test } from 'bun:test'
import '../comum/i18n'
import { renderToStaticMarkup } from 'react-dom/server'
import { BotaoAprovar, textoDecidido } from './BotaoAprovar'
import { hora } from './base'

/** Only the visible label (the others stay hidden to keep the width). */
const visivel = (h: string) => [...h.matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]).filter(Boolean)

describe('BotaoAprovar', () => {
  test('reversible action: normal Approve button', () => {
    const h = renderToStaticMarkup(<BotaoAprovar onAprova={() => {}} />)
    expect(visivel(h)).toEqual(['Approve'])
    expect(h).not.toContain('Hold')
  })
  test('irreversible action: asks to hold and explains', () => {
    const h = renderToStaticMarkup(<BotaoAprovar irreversivel onAprova={() => {}} />)
    expect(visivel(h)).toContain('Hold to approve')
    expect(h).toContain('This can&#x27;t be undone')
    expect(h).toContain('aria-describedby')
  })
  test('sending: full fill, busy, without losing focus', () => {
    for (const irreversivel of [false, true]) {
      const h = renderToStaticMarkup(
        <BotaoAprovar irreversivel={irreversivel} estado="enviando" onAprova={() => {}} />,
      )
      expect(visivel(h)).toContain('Approving…')
      expect(h).toContain('aria-busy="true"')
      expect(h).toContain('aria-disabled="true"')
      expect(h).not.toContain('disabled=""')
    }
    const h = renderToStaticMarkup(<BotaoAprovar irreversivel estado="enviando" onAprova={() => {}} />)
    expect(h).toContain('enviando')
  })
  test('stable width: the labels of all states are in the button', () => {
    const h = renderToStaticMarkup(<BotaoAprovar irreversivel onAprova={() => {}} />)
    for (const r of ['Hold to approve', 'Hold…', 'Approving…']) expect(h).toContain(r)
    expect(h.match(/botao-rotulo-oculto/g)?.length).toBe(2)
  })
  test('another verb becomes a gerund', () => {
    const h = renderToStaticMarkup(
      <BotaoAprovar estado="enviando" onAprova={() => {}}>
        Allow
      </BotaoAprovar>,
    )
    expect(visivel(h)).toContain('Allowing…')
  })
  test('error: fixed sentence in an alert, button active', () => {
    const h = renderToStaticMarkup(<BotaoAprovar irreversivel estado="erro" onAprova={() => {}} />)
    expect(h).toContain('role="alert"')
    expect(h).toContain('Couldn&#x27;t approve. Hold again to retry.')
    expect(h).not.toContain('disabled')
    const id = /id="([^"]+)"[^>]*role="alert"/.exec(h)?.[1]
    expect(id).toBeTruthy()
    expect(h).toMatch(new RegExp(`aria-describedby="[^"]*${id}`))
  })
  test('error on a reversible action: asks to tap again', () => {
    const h = renderToStaticMarkup(<BotaoAprovar estado="erro" onAprova={() => {}} />)
    expect(h).toContain('Couldn&#x27;t approve. Tap again to retry.')
  })
  test('already decided: disabled, with who decided', () => {
    const h = renderToStaticMarkup(
      <BotaoAprovar irreversivel estado="decidido" decidiu={{ nome: 'Ana' }} onAprova={() => {}} />,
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
      <BotaoAprovar
        estado="decidido"
        decidiu={{ porVoce: true, resultado: 'approved' }}
        onAprova={() => {}}
      />,
    )
    const x = renderToStaticMarkup(
      <BotaoAprovar
        estado="decidido"
        decidiu={{ porVoce: true, resultado: 'declined' }}
        onAprova={() => {}}
      />,
    )
    expect(ok).toContain('m5 12 5 5')
    expect(x).toContain('M6 6l12 12')
    expect(x).toContain('Refused by you')
  })
  test('already-decided text', () => {
    expect(textoDecidido()).toBe('Already decided')
    expect(textoDecidido({ porVoce: true })).toBe('Approved by you')
    expect(textoDecidido({ porVoce: true, resultado: 'declined' })).toBe('Refused by you')
    expect(textoDecidido({ nome: 'Ana' })).toBe('Already decided by Ana')
    const em = new Date(2026, 11, 11, 21, 40).getTime()
    expect(textoDecidido({ nome: 'Ana', em })).toBe(`Already decided by Ana, at ${hora(em)}`)
  })
  test('without state: no error and no lock', () => {
    const h = renderToStaticMarkup(<BotaoAprovar irreversivel onAprova={() => {}} />)
    expect(h).not.toContain('role="alert"')
    expect(h).not.toContain('disabled')
    expect(h).not.toContain('aria-busy')
  })
})
