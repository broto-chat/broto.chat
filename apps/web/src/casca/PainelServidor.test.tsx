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

describe('painel do servidor no login', () => {
  test('online mostra versão, endereço da página e o público à parte', () => {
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

  test('público igual ao endereço da página não repete', () => {
    const h = renderToStaticMarkup(
      <PainelServidorVista
        estado={{ tipo: 'ok', info: info({ publico: 'https://x.dev/' }) }}
        endereco="x.dev"
        noApp={false}
      />,
    )
    expect(h).not.toContain('Public')
  })

  test('público null mostra só o endereço da página', () => {
    const h = renderToStaticMarkup(
      <PainelServidorVista estado={{ tipo: 'ok', info: info() }} endereco="localhost:3000" noApp={false} />,
    )
    expect(h).toContain('Online')
    expect(h).toContain('localhost:3000')
    expect(h).not.toContain('Public')
    expect(h).not.toContain('null')
  })

  test('verificando, sem endereço, mostra Este computador', () => {
    const h = renderToStaticMarkup(<PainelServidorVista estado={{ tipo: 'carregando' }} endereco="" noApp />)
    expect(h).toContain('Checking…')
    expect(h).not.toContain('Online')
    expect(h).toContain('endereco suave')
    expect(h).toContain('>This computer<')
  })

  test('sem resposta e no app', () => {
    const h = renderToStaticMarkup(
      <PainelServidorVista estado={{ tipo: 'fora' }} endereco="localhost:3000" noApp />,
    )
    expect(h).toContain('No answer')
    expect(h).toContain('localhost:3000')
    expect(h).toContain('This computer (app)')
  })

  test('resposta sem app (proxy com HTML) não vira Online', () => {
    const lixo = { ok: true } as unknown as ReturnType<typeof info>
    const h = renderToStaticMarkup(
      <PainelServidorVista estado={{ tipo: 'ok', info: lixo }} endereco="x.dev" noApp={false} />,
    )
    expect(h).toContain('No answer')
    expect(h).not.toContain('Online')
    expect(h).not.toContain('undefined')
  })

  test('infoValida exige ok true e app', () => {
    expect(infoValida(info())).toBe(true)
    expect(infoValida(info({ ok: false }))).toBe(false)
    expect(infoValida({ ok: true })).toBe(false)
    expect(infoValida('<html>')).toBe(false)
    expect(infoValida(null)).toBe(false)
  })

  test('hostDe tira protocolo e barra', () => {
    expect(hostDe('https://x.dev/')).toBe('x.dev')
    expect(hostDe('x.dev')).toBe('x.dev')
  })
})
