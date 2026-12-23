import { describe, expect, test } from 'bun:test'
import { linkDaMensagem, mensagemDoLink, semMensagem } from './linkMensagem'

describe('message link', () => {
  test('builds the address with the conversation and the message', () => {
    expect(linkDaMensagem('https://broto.exemplo', 'w1', 'c 2', 'm/3')).toBe(
      'https://broto.exemplo/w/w1/c/c%202?m=m%2F3',
    )
  })
  test('reads the message from the address', () => {
    expect(mensagemDoLink('?m=abc')).toBe('abc')
    expect(mensagemDoLink('?x=1&m=m%2F3')).toBe('m/3')
    expect(mensagemDoLink('')).toBeNull()
    expect(mensagemDoLink('?m=')).toBeNull()
  })
  test('removes only the ?m from the address', () => {
    expect(semMensagem('/w/w1/c/c2', '?m=abc')).toBe('/w/w1/c/c2')
    expect(semMensagem('/w/w1/c/c2', '?x=1&m=abc')).toBe('/w/w1/c/c2?x=1')
  })
})
