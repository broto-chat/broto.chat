import { describe, expect, test } from 'bun:test'
import type { Guard } from './guard'
import { resources, viewOnlyFilter, xtigervncArgs } from './screen'

const after = (args: string[], option: string) => args[args.indexOf(option) + 1]

describe('agent VNC', () => {
  test('listens only on the file socket, readable only by the owner, no TCP port', () => {
    const a = xtigervncArgs(40, '/raiz/telas/lia.sock')
    expect(a[0]).toBe('Xtigervnc')
    expect(after(a, '-rfbport')).toBe('-1')
    expect(after(a, '-nolisten')).toBe('tcp')
    expect(after(a, '-rfbunixpath')).toBe('/raiz/telas/lia.sock')
    expect(after(a, '-rfbunixmode')).toBe('0600')
  })
})

describe('screen with isolation on', () => {
  test('the work area is never started outside the sandbox', () => {
    const everything = () => true
    expect(resources(null, everything).tela).toBe(true)
    expect(resources({} as Guard, everything).tela).toBe(false)
  })
})

describe('viewer-only filter', () => {
  const start = Buffer.concat([Buffer.from('RFB 003.008\n'), Buffer.from([1]), Buffer.from([1])])
  const requestScreen = Buffer.from([3, 0, 0, 0, 0, 0, 5, 0, 3, 32])

  test('clipboard and screen size do not pass', () => {
    const f = viewOnlyFilter()
    const text = Buffer.from('senha')
    const clipboardArea = Buffer.concat([Buffer.from([6, 0, 0, 0, 0, 0, 0, text.length]), text])
    const size = Buffer.concat([Buffer.from([251, 0, 5, 0, 3, 32, 1, 0]), Buffer.alloc(16)])
    const output = f(Buffer.concat([start, clipboardArea, size, requestScreen]))
    expect(output).toEqual(Buffer.concat([start, requestScreen]))
  })

  test('an unknown message cuts off everything after it', () => {
    const f = viewOnlyFilter()
    const key = Buffer.from([4, 1, 0, 0, 0, 0, 0, 0x61])
    const output = f(Buffer.concat([start, requestScreen, Buffer.from([99, 0, 0, 0]), key, requestScreen]))
    expect(output).toEqual(Buffer.concat([start, requestScreen]))
  })
})
