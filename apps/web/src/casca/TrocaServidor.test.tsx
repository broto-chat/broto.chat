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

describe('trocar de servidor no login', () => {
  test('este computador vem primeiro, depois os servidores sem o protocolo', () => {
    expect(opcoesDeServidor(dados).map((o) => o.nome)).toEqual(['This computer', 'broto.masp.digital'])
    expect(nomeDoAtual('https://broto.masp.digital')).toBe('broto.masp.digital')
    expect(nomeDoAtual('local')).toBe('This computer')
  })
  test('fechado mostra só onde está', () => {
    const h = vista()
    expect(h).toContain('This computer')
    expect(h).toContain('Change')
    expect(h).not.toContain('broto.masp.digital')
  })
  test('aberto lista os lugares e marca o atual', () => {
    const h = vista({ aberto: true })
    expect(h).toContain('broto.masp.digital')
    expect(h).toContain('aria-current="true"')
    expect(h).toContain('Server address')
  })
  test('trocando trava as opções e o erro é anunciado', () => {
    const h = vista({ aberto: true, indo: 'https://broto.masp.digital', erro: 'Não achei.' })
    expect(h).toContain('Connecting…')
    expect(h).toContain('disabled')
    expect(h).toContain('role="alert"')
  })
  test('fora do app, nada aparece', () => {
    expect(renderToStaticMarkup(<TrocaServidor />)).toBe('')
  })
})
