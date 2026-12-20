import { describe, expect, test } from 'bun:test'
import { pathToFileURL } from 'node:url'
import { ehPaginaDoInicio } from './paginaInicio'

const caminho = '/Applications/broto.chat.app/Contents/Resources/inicio/index.html'
const url = pathToFileURL(caminho).href

describe('página das boas-vindas na janela única', () => {
  test('a página local das boas-vindas vale, com busca ou âncora', () => {
    expect(ehPaginaDoInicio(url, caminho)).toBe(true)
    expect(ehPaginaDoInicio(`${url}?erro=1#topo`, caminho)).toBe(true)
  })

  test('caminho com espaço, como a pasta do app, vale', () => {
    const comEspaco = '/Users/a/Application Support/inicio/index.html'
    expect(ehPaginaDoInicio(pathToFileURL(comEspaco).href, comEspaco)).toBe(true)
  })

  test('a interface do broto e outras páginas locais não valem', () => {
    expect(ehPaginaDoInicio('http://127.0.0.1:4321/', caminho)).toBe(false)
    expect(ehPaginaDoInicio('https://broto.exemplo.com/inicio/index.html', caminho)).toBe(false)
    expect(ehPaginaDoInicio(url.replace('index.html', 'carregando.html'), caminho)).toBe(false)
    expect(ehPaginaDoInicio('file://outro-host/x/index.html', caminho)).toBe(false)
    expect(ehPaginaDoInicio('', caminho)).toBe(false)
  })
})
