import { expect, test } from 'bun:test'
import { chmodSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { networkFilter } from '../src/networkFilter'
import { launchBrowser } from '../src/page'

function fakeBrowser(filterFails = true, replaced = false, navigated: string[] = []) {
  const folder = temporaryFolder('broto-browser-')
  const log = join(folder, 'calls.log')
  const bin = join(folder, 'browser')
  writeFileSync(
    bin,
    `#!${process.execPath}
const fs = require('node:fs')
const send = (m) => fs.writeSync(4, JSON.stringify(m) + '\\0')
let rest = ''
fs.createReadStream(null, { fd: 3 }).on('data', (d) => {
  rest += d
  const lines = rest.split('\\0')
  rest = lines.pop()
  for (const line of lines) {
    const m = JSON.parse(line)
    fs.appendFileSync(${JSON.stringify(log)}, m.method + (m.sessionId ? ' ' + m.sessionId : '') + '\\n')
    if (${filterFails} && m.method === 'Fetch.enable') {
      send({ id: m.id, error: { message: 'no Fetch here' } })
      continue
    }
    send({ id: m.id, result: m.method === 'Target.createTarget' ? { targetId: 't1' } : {} })
    if (m.method === 'Page.navigate')
      ${JSON.stringify(navigated)}.forEach((url, i) =>
        send({ method: 'Fetch.requestPaused', sessionId: m.sessionId, params: { requestId: 'r' + i, request: { url } } }))
    if (m.method === 'Fetch.failRequest' || m.method === 'Fetch.continueRequest')
      fs.appendFileSync(${JSON.stringify(log)}, m.method + ' ' + m.params.requestId + '\\n')
    if (m.method === 'Target.createTarget')
      for (const sessionId of ['s1', 's2']) {
        send({ method: 'Target.attachedToTarget', params: { sessionId, waitingForDebugger: true, targetInfo: { targetId: 't1', type: 'page' } } })
        if (${replaced} && sessionId === 's1')
          send({ method: 'Target.detachedFromTarget', params: { sessionId, targetId: 't1' } })
      }
  }
})
`,
  )
  chmodSync(bin, 0o755)
  return { bin, calls: () => readFileSync(log, 'utf8').split('\n') }
}

test('a tab whose network filter does not start is closed, never resumed', async () => {
  const fake = fakeBrowser()
  const browser = launchBrowser(fake.bin, [], undefined, async () => true)
  try {
    await expect(browser.abre('https://public.exemplo/')).rejects.toThrow('no Fetch here')
    await browser.abre('https://public.exemplo/').catch(() => {})
    expect(fake.calls()).toContain('Target.closeTarget')
    expect(fake.calls().filter((c) => /^(Runtime.runIf|Page.navigate)/.test(c))).toEqual([])
  } finally {
    browser.kill()
  }
})

for (const replaced of [false, true])
  test(`a target attached again is filtered before it resumes, earlier session gone: ${replaced}`, async () => {
    const fake = fakeBrowser(false, replaced)
    const browser = launchBrowser(fake.bin, [], undefined, async () => true)
    try {
      await browser.abre('https://public.exemplo/')
      await Bun.sleep(300)
      const calls = fake.calls()
      const enabled = calls.indexOf('Fetch.enable s2')
      expect(enabled).toBeGreaterThan(-1)
      expect(calls.indexOf('Runtime.runIfWaitingForDebugger s2')).toBeGreaterThan(enabled)
    } finally {
      browser.kill()
    }
  })

test('a target attached twice has both sessions resumed', async () => {
  const fake = fakeBrowser(false)
  const browser = launchBrowser(fake.bin, [], undefined, async () => true)
  try {
    await browser.abre('https://public.exemplo/')
    await Bun.sleep(300)
    expect(fake.calls()).toContain('Runtime.runIfWaitingForDebugger s1')
    expect(fake.calls()).toContain('Runtime.runIfWaitingForDebugger s2')
  } finally {
    browser.kill()
  }
})

test('a redirect or a click to a forbidden destination is blocked', async () => {
  const fake = fakeBrowser(false, false, ['https://public.exemplo/', 'http://127.0.0.1/inside'])
  const browser = launchBrowser(
    fake.bin,
    [],
    undefined,
    networkFilter('ana', async () => ['93.184.216.34']),
  )
  try {
    await browser.abre('https://public.exemplo/')
    await Bun.sleep(300)
    expect(fake.calls()).toContain('Fetch.continueRequest r0')
    expect(fake.calls()).toContain('Fetch.failRequest r1')
    expect(fake.calls()).not.toContain('Fetch.continueRequest r1')
  } finally {
    browser.kill()
  }
})
