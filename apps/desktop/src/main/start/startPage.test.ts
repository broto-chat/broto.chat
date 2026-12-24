import { describe, expect, test } from 'bun:test'
import { pathToFileURL } from 'node:url'
import { isStartPage } from './startPage'

const path = '/Applications/broto.chat.app/Contents/Resources/inicio/index.html'
const url = pathToFileURL(path).href

describe('welcome page in the single window', () => {
  test('the local welcome page counts, with a query or anchor', () => {
    expect(isStartPage(url, path)).toBe(true)
    expect(isStartPage(`${url}?error=1#top`, path)).toBe(true)
  })

  test('a path with a space, like the app folder, counts', () => {
    const withSpace = '/Users/a/Application Support/inicio/index.html'
    expect(isStartPage(pathToFileURL(withSpace).href, withSpace)).toBe(true)
  })

  test('the Broto interface and other local pages do not count', () => {
    expect(isStartPage('http://127.0.0.1:4321/', path)).toBe(false)
    expect(isStartPage('https://broto.example.com/inicio/index.html', path)).toBe(false)
    expect(isStartPage(url.replace('index.html', 'loading.html'), path)).toBe(false)
    expect(isStartPage('file://other-host/x/index.html', path)).toBe(false)
    expect(isStartPage('', path)).toBe(false)
  })
})
