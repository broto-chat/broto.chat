import { describe, expect, test } from 'bun:test'
import { tmpdir } from 'node:os'
import { runWithLimits } from './command'

const options = { cwd: tmpdir(), env: { PATH: process.env.PATH } }
const limits = { segundos: 1, maxSaidaKb: 16 }

describe.skipIf(process.platform === 'win32')('rodaComLimites', () => {
  test('cancel kills the whole group, even with a child holding the pipe', async () => {
    const control = new AbortController()
    setTimeout(() => control.abort(), 200)
    const r = await runWithLimits(
      ['sh', '-c', 'sleep 30; echo x'],
      { ...options, sinal: control.signal },
      { segundos: 20, maxSaidaKb: 16 },
    )
    expect(r.ms).toBeLessThan(5000)
    expect(r.saida).not.toContain('x')
  })

  test('a grandchild that escapes the group and holds the pipe does not trap the result', async () => {
    const script =
      "const p = Bun.spawn(['sleep', '30'], { detached: true, stdout: 'inherit', stderr: 'inherit' }); p.unref(); console.log(p.pid)"
    const r = await runWithLimits([process.execPath, '-e', script], options, limits)
    const pid = Number(r.saida.trim().split('\n')[0])
    if (pid > 0)
      try {
        process.kill(pid, 'SIGKILL')
      } catch {}
    expect(r.estouro).toBe('tempo')
    expect(r.ms).toBeLessThan(5000)
  })
})
