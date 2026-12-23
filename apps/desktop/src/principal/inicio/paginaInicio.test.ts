import { describe, expect, test } from 'bun:test'
import { pathToFileURL } from 'node:url'
import { ehPaginaDoInicio } from './paginaInicio'

const caminho = '/Applications/broto.chat.app/Contents/Resources/inicio/index.html'
const url = pathToFileURL(caminho).href

describe('welcome page in the single window', () => {
  test('the local welcome page counts, with a query or anchor', () => {
    expect(ehPaginaDoInicio(url, caminho)).toBe(true)
    expect(ehPaginaDoInicio(`${url}?error=1#top`, caminho)).toBe(true)
  })

  test('a path with a space, like the app folder, counts', () => {
    const comEspaco = '/Users/a/Application Support/inicio/index.html'
    expect(ehPaginaDoInicio(pathToFileURL(comEspaco).href, comEspaco)).toBe(true)
  })

  test('the Broto interface and other local pages do not count', () => {
    expect(ehPaginaDoInicio('http://127.0.0.1:4321/', caminho)).toBe(false)
    expect(ehPaginaDoInicio('https://broto.example.com/inicio/index.html', caminho)).toBe(false)
    expect(ehPaginaDoInicio(url.replace('index.html', 'loading.html'), caminho)).toBe(false)
    expect(ehPaginaDoInicio('file://other-host/x/index.html', caminho)).toBe(false)
    expect(ehPaginaDoInicio('', caminho)).toBe(false)
  })
})
