import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { nomeDoAtual, opcoesDeServidor, TrocaServidor, TrocaServidorVista } from './TrocaServidor'

const dados = { atual: 'local', lista: ['https://broto.masp.digital'] }
const nada = () => {}
const vista = (muda: Partial<Parameters<typeof TrocaServidorVista>[0]> = {}) =>
  renderToStaticMarkup(
    <TrocaServidorVista
      dados={dados}
      aberto={false}
      indo={null}
      erro=""
      endereco=""
      aoAbrir={nada}
      aoEscolher={nada}
      aoDigitar={nada}
      aoConectar={nada}
      {...muda}
    />,
  )

describe('switch server on login', () => {
  test('this computer comes first, then the servers without the protocol', () => {
    expect(opcoesDeServidor(dados).map((o) => o.nome)).toEqual(['This computer', 'broto.masp.digital'])
    expect(nomeDoAtual('https://broto.masp.digital')).toBe('broto.masp.digital')
    expect(nomeDoAtual('local')).toBe('This computer')
  })
  test('closed shows only where you are', () => {
    const h = vista()
    expect(h).toContain('This computer')
    expect(h).toContain('Change')
    expect(h).not.toContain('broto.masp.digital')
  })
  test('open lists the places and marks the current one', () => {
    const h = vista({ aberto: true })
    expect(h).toContain('broto.masp.digital')
    expect(h).toContain('aria-current="true"')
    expect(h).toContain('Server address')
  })
  test('switching locks the options and the error is announced', () => {
    const h = vista({ aberto: true, indo: 'https://broto.masp.digital', erro: 'Not found.' })
    expect(h).toContain('Connecting…')
    expect(h).toContain('disabled')
    expect(h).toContain('role="alert"')
  })
  test('outside the app, nothing shows', () => {
    expect(renderToStaticMarkup(<TrocaServidor />)).toBe('')
  })
})
