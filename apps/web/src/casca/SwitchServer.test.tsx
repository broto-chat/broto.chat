import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { currentName, SwitchServer, SwitchServerView, serverOptions } from './SwitchServer'

const data = { atual: 'local', lista: ['https://broto.masp.digital'] }
const nothing = () => {}
const seen = (change: Partial<Parameters<typeof SwitchServerView>[0]> = {}) =>
  renderToStaticMarkup(
    <SwitchServerView
      dados={data}
      aberto={false}
      indo={null}
      erro=""
      endereco=""
      aoAbrir={nothing}
      aoEscolher={nothing}
      aoDigitar={nothing}
      aoConectar={nothing}
      {...change}
    />,
  )

describe('switch server on login', () => {
  test('this computer comes first, then the servers without the protocol', () => {
    expect(serverOptions(data).map((o) => o.nome)).toEqual(['This computer', 'broto.masp.digital'])
    expect(currentName('https://broto.masp.digital')).toBe('broto.masp.digital')
    expect(currentName('local')).toBe('This computer')
  })
  test('closed shows only where you are', () => {
    const h = seen()
    expect(h).toContain('This computer')
    expect(h).toContain('Change')
    expect(h).not.toContain('broto.masp.digital')
  })
  test('open lists the places and marks the current one', () => {
    const h = seen({ aberto: true })
    expect(h).toContain('broto.masp.digital')
    expect(h).toContain('aria-current="true"')
    expect(h).toContain('Server address')
  })
  test('switching locks the options and the error is announced', () => {
    const h = seen({ aberto: true, indo: 'https://broto.masp.digital', erro: 'Not found.' })
    expect(h).toContain('Connecting…')
    expect(h).toContain('disabled')
    expect(h).toContain('role="alert"')
  })
  test('outside the app, nothing shows', () => {
    expect(renderToStaticMarkup(<SwitchServer />)).toBe('')
  })
})
