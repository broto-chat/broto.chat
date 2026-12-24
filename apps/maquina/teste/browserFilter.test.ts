import { expect, test } from 'bun:test'
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lancaNavegador } from '../src/pagina'

function fakeBrowser(filterFails = true) {
  const folder = mkdtempSync(join(tmpdir(), 'broto-browser-'))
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
    if (m.method === 'Target.createTarget')
      for (const sessionId of ['s1', 's2'])
        send({ method: 'Target.attachedToTarget', params: { sessionId, waitingForDebugger: true, targetInfo: { targetId: 't1', type: 'page' } } })
  }
})
`,
  )
  chmodSync(bin, 0o755)
  return { bin, calls: () => readFileSync(log, 'utf8').split('\n') }
}

test('a tab whose network filter does not start is closed, never resumed', async () => {
  const fake = fakeBrowser()
  const browser = lancaNavegador(fake.bin, [], undefined, async () => true)
  try {
    await expect(browser.abre('https://public.exemplo/')).rejects.toThrow('no Fetch here')
    await browser.abre('https://public.exemplo/').catch(() => {})
    expect(fake.calls()).toContain('Target.closeTarget')
    expect(fake.calls().filter((c) => /^(Runtime.runIf|Page.navigate)/.test(c))).toEqual([])
  } finally {
    browser.kill()
  }
})

test('a target attached twice has both sessions resumed', async () => {
  const fake = fakeBrowser(false)
  const browser = lancaNavegador(fake.bin, [], undefined, async () => true)
  try {
    await browser.abre('https://public.exemplo/')
    await Bun.sleep(300)
    expect(fake.calls()).toContain('Runtime.runIfWaitingForDebugger s1')
    expect(fake.calls()).toContain('Runtime.runIfWaitingForDebugger s2')
  } finally {
    browser.kill()
  }
})
