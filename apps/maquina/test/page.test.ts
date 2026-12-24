import { afterEach, describe, expect, test } from 'bun:test'
import { join } from 'node:path'
import { ARGS_DEPURACAO, type Browser, launchBrowser } from '../src/page'

const fake = join(import.meta.dir, 'fake-chrome.ts')
let nav: Browser | null = null
afterEach(() => nav?.kill())

describe('agent browser', () => {
  test('depura por pipe, nunca por porta TCP', () => {
    expect(ARGS_DEPURACAO).toEqual(['--remote-debugging-pipe'])
    expect(() => launchBrowser(process.execPath, ['--remote-debugging-port=9222'])).toThrow()
    expect(() => launchBrowser(process.execPath, ['--remote-debugging-address=0.0.0.0'])).toThrow()
  })

  test('avalia na aba atual falando pelos pipes', async () => {
    nav = launchBrowser(process.execPath, [fake])
    expect(await nav.avalia<string>('1+1')).toBe('ok:1+1')
  })

  test('fails cleanly when the browser closes', async () => {
    nav = launchBrowser(process.execPath, ['-e', 'process.exit(0)'])
    await Bun.sleep(300)
    await expect(nav.avalia('1')).rejects.toThrow()
  })
})
