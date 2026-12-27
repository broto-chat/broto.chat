import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { hostOf, infoValid, ServerPanelView } from './ServerPanel'

const info = (p: Partial<{ ok: boolean; app: string; versao: string; publico: string | null }> = {}) => ({
  ok: true,
  app: 'broto.chat',
  versao: '0.2.0',
  publico: null,
  ...p,
})

describe('server panel on login', () => {
  test('online shows version, page address and the public one separately', () => {
    const h = renderToStaticMarkup(
      <ServerPanelView
        state={{ tipo: 'ok', info: info({ publico: 'https://x.dev' }) }}
        address="localhost:3000"
        inApp={false}
      />,
    )
    expect(h).toContain('broto.chat 0.2.0')
    expect(h).toContain('Online')
    expect(h).toContain('localhost:3000')
    expect(h).toContain('Public')
    expect(h).toContain('https://x.dev')
    expect(h).toContain('Browser')
  })

  test('public equal to the page address is not repeated', () => {
    const h = renderToStaticMarkup(
      <ServerPanelView
        state={{ tipo: 'ok', info: info({ publico: 'https://x.dev/' }) }}
        address="x.dev"
        inApp={false}
      />,
    )
    expect(h).not.toContain('Public')
  })

  test('null public shows only the page address', () => {
    const h = renderToStaticMarkup(
      <ServerPanelView state={{ tipo: 'ok', info: info() }} address="localhost:3000" inApp={false} />,
    )
    expect(h).toContain('Online')
    expect(h).toContain('localhost:3000')
    expect(h).not.toContain('Public')
    expect(h).not.toContain('null')
  })

  test('checking, without address, shows This computer', () => {
    const h = renderToStaticMarkup(<ServerPanelView state={{ tipo: 'carregando' }} address="" inApp />)
    expect(h).toContain('Checking…')
    expect(h).not.toContain('Online')
    expect(h).toContain('endereco suave')
    expect(h).toContain('>This computer<')
  })

  test('no answer and in the app', () => {
    const h = renderToStaticMarkup(
      <ServerPanelView state={{ tipo: 'fora' }} address="localhost:3000" inApp />,
    )
    expect(h).toContain('No answer')
    expect(h).toContain('localhost:3000')
    expect(h).toContain('This computer (app)')
  })

  test('answer without app (proxy with HTML) does not become Online', () => {
    const trash = { ok: true } as unknown as ReturnType<typeof info>
    const h = renderToStaticMarkup(
      <ServerPanelView state={{ tipo: 'ok', info: trash }} address="x.dev" inApp={false} />,
    )
    expect(h).toContain('No answer')
    expect(h).not.toContain('Online')
    expect(h).not.toContain('undefined')
  })

  test('infoValida requires ok true and app', () => {
    expect(infoValid(info())).toBe(true)
    expect(infoValid(info({ ok: false }))).toBe(false)
    expect(infoValid({ ok: true })).toBe(false)
    expect(infoValid('<html>')).toBe(false)
    expect(infoValid(null)).toBe(false)
  })

  test('hostDe strips protocol and slash', () => {
    expect(hostOf('https://x.dev/')).toBe('x.dev')
    expect(hostOf('x.dev')).toBe('x.dev')
  })
})
