import { describe, expect, test } from 'bun:test'
import { tmpdir } from 'node:os'
import { rodaComLimites } from './comando'

const opcoes = { cwd: tmpdir(), env: { PATH: process.env.PATH } }
const limites = { segundos: 1, maxSaidaKb: 16 }

describe.skipIf(process.platform === 'win32')('rodaComLimites', () => {
  test('cancel kills the whole group, even with a child holding the pipe', async () => {
    const controle = new AbortController()
    setTimeout(() => controle.abort(), 200)
    const r = await rodaComLimites(
      ['sh', '-c', 'sleep 30; echo x'],
      { ...opcoes, sinal: controle.signal },
      { segundos: 20, maxSaidaKb: 16 },
    )
    expect(r.ms).toBeLessThan(5000)
    expect(r.saida).not.toContain('x')
  })

  test('a grandchild that escapes the group and holds the pipe does not trap the result', async () => {
    const script =
      "const p = Bun.spawn(['sleep', '30'], { detached: true, stdout: 'inherit', stderr: 'inherit' }); p.unref(); console.log(p.pid)"
    const r = await rodaComLimites([process.execPath, '-e', script], opcoes, limites)
    const pid = Number(r.saida.trim().split('\n')[0])
    if (pid > 0)
      try {
        process.kill(pid, 'SIGKILL')
      } catch {}
    expect(r.estouro).toBe('tempo')
    expect(r.ms).toBeLessThan(5000)
  })
})
