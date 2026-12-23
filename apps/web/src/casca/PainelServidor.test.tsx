import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { hostDe, infoValida, PainelServidorVista } from './PainelServidor'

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
      <PainelServidorVista
        estado={{ tipo: 'ok', info: info({ publico: 'https://x.dev' }) }}
        endereco="localhost:3000"
        noApp={false}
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
      <PainelServidorVista
        estado={{ tipo: 'ok', info: info({ publico: 'https://x.dev/' }) }}
        endereco="x.dev"
        noApp={false}
      />,
    )
    expect(h).not.toContain('Public')
  })

  test('null public shows only the page address', () => {
    const h = renderToStaticMarkup(
      <PainelServidorVista estado={{ tipo: 'ok', info: info() }} endereco="localhost:3000" noApp={false} />,
    )
    expect(h).toContain('Online')
    expect(h).toContain('localhost:3000')
    expect(h).not.toContain('Public')
    expect(h).not.toContain('null')
  })

  test('checking, without address, shows This computer', () => {
    const h = renderToStaticMarkup(<PainelServidorVista estado={{ tipo: 'carregando' }} endereco="" noApp />)
    expect(h).toContain('Checking…')
    expect(h).not.toContain('Online')
    expect(h).toContain('endereco suave')
    expect(h).toContain('>This computer<')
  })

  test('no answer and in the app', () => {
    const h = renderToStaticMarkup(
      <PainelServidorVista estado={{ tipo: 'fora' }} endereco="localhost:3000" noApp />,
    )
    expect(h).toContain('No answer')
    expect(h).toContain('localhost:3000')
    expect(h).toContain('This computer (app)')
  })

  test('answer without app (proxy with HTML) does not become Online', () => {
    const lixo = { ok: true } as unknown as ReturnType<typeof info>
    const h = renderToStaticMarkup(
      <PainelServidorVista estado={{ tipo: 'ok', info: lixo }} endereco="x.dev" noApp={false} />,
    )
    expect(h).toContain('No answer')
    expect(h).not.toContain('Online')
    expect(h).not.toContain('undefined')
  })

  test('infoValida requires ok true and app', () => {
    expect(infoValida(info())).toBe(true)
    expect(infoValida(info({ ok: false }))).toBe(false)
    expect(infoValida({ ok: true })).toBe(false)
    expect(infoValida('<html>')).toBe(false)
    expect(infoValida(null)).toBe(false)
  })

  test('hostDe strips protocol and slash', () => {
    expect(hostDe('https://x.dev/')).toBe('x.dev')
    expect(hostDe('x.dev')).toBe('x.dev')
  })
})
