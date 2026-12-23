import { describe, expect, test } from 'bun:test'
import '../comum/i18n'
import { renderToStaticMarkup } from 'react-dom/server'
import { BotaoAprovar, textoDecidido } from './BotaoAprovar'
import { hora } from './base'

/** Só o rótulo visível (os outros ficam ocultos para manter a largura). */
const visivel = (h: string) => [...h.matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]).filter(Boolean)

describe('BotaoAprovar', () => {
  test('ação que volta: botão normal de Aprovar', () => {
    const h = renderToStaticMarkup(<BotaoAprovar onAprova={() => {}} />)
    expect(visivel(h)).toEqual(['Approve'])
    expect(h).not.toContain('Hold')
  })
  test('ação que não volta: pede segurar e explica', () => {
    const h = renderToStaticMarkup(<BotaoAprovar irreversivel onAprova={() => {}} />)
    expect(visivel(h)).toContain('Hold to approve')
    expect(h).toContain('This can&#x27;t be undone')
    expect(h).toContain('aria-describedby')
  })
  test('enviando: preenchimento cheio, ocupado, sem perder o foco', () => {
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
  test('largura estável: os rótulos de todos os estados estão no botão', () => {
    const h = renderToStaticMarkup(<BotaoAprovar irreversivel onAprova={() => {}} />)
    for (const r of ['Hold to approve', 'Hold…', 'Approving…']) expect(h).toContain(r)
    expect(h.match(/botao-rotulo-oculto/g)?.length).toBe(2)
  })
  test('outro verbo vira gerúndio', () => {
    const h = renderToStaticMarkup(
      <BotaoAprovar estado="enviando" onAprova={() => {}}>
        Allow
      </BotaoAprovar>,
    )
    expect(visivel(h)).toContain('Allowing…')
  })
  test('erro: frase fixa em alerta, botão ativo', () => {
    const h = renderToStaticMarkup(<BotaoAprovar irreversivel estado="erro" onAprova={() => {}} />)
    expect(h).toContain('role="alert"')
    expect(h).toContain('Couldn&#x27;t approve. Hold again to retry.')
    expect(h).not.toContain('disabled')
    const id = /id="([^"]+)"[^>]*role="alert"/.exec(h)?.[1]
    expect(id).toBeTruthy()
    expect(h).toMatch(new RegExp(`aria-describedby="[^"]*${id}`))
  })
  test('erro na ação que volta: pede tocar de novo', () => {
    const h = renderToStaticMarkup(<BotaoAprovar estado="erro" onAprova={() => {}} />)
    expect(h).toContain('Couldn&#x27;t approve. Tap again to retry.')
  })
  test('já decidido: desabilitado, com quem decidiu', () => {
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
  test('já decidido: ícone segue o resultado', () => {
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
  test('texto do já decidido', () => {
    expect(textoDecidido()).toBe('Already decided')
    expect(textoDecidido({ porVoce: true })).toBe('Approved by you')
    expect(textoDecidido({ porVoce: true, resultado: 'declined' })).toBe('Refused by you')
    expect(textoDecidido({ nome: 'Ana' })).toBe('Already decided by Ana')
    const em = new Date(2026, 11, 11, 21, 40).getTime()
    expect(textoDecidido({ nome: 'Ana', em })).toBe(`Already decided by Ana, at ${hora(em)}`)
  })
  test('sem estado: nada de erro nem trava', () => {
    const h = renderToStaticMarkup(<BotaoAprovar irreversivel onAprova={() => {}} />)
    expect(h).not.toContain('role="alert"')
    expect(h).not.toContain('disabled')
    expect(h).not.toContain('aria-busy')
  })
})
