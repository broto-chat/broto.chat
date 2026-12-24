import { afterAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { outputPorts, ProcessManager } from './processes'
import { temporaryFolder } from './temporary'

const folder = temporaryFolder('broto-proc-')
afterAll(() => rmSync(folder, { recursive: true, force: true }))
const wait = async (f: () => boolean, ms = 5000) => {
  for (let t = 0; t < ms && !f(); t += 50) await Bun.sleep(50)
}

describe('outputPorts', () => {
  test('finds announced ports, without stray numbers', () => {
    expect(
      outputPorts('  ➜  Local:   http://localhost:5173/\nListening on port 3000\nhttp://0.0.0.0:8080'),
    ).toEqual([3000, 5173, 8080])
    expect(outputPorts('compilou 12 módulos em 340 ms')).toEqual([])
  })
})

describe('ProcessManager', () => {
  const g = new ProcessManager({ ambiente: () => ({ PATH: process.env.PATH }) })

  test('runs in the background, reads output and ports, and stops the whole group', async () => {
    const p = g.start({
      agente: 'a1',
      pasta: folder,
      nome: 'servidor',
      comando: 'echo "servidor em http://localhost:4321"; sleep 30 & wait',
    })
    expect(p.estado).toBe('rodando')
    await wait(() => g.sees('a1', folder, p.id).saida.includes('4321'))
    const v = g.sees('a1', folder, p.id)
    expect(v.portas).toEqual([4321])
    expect(v.saida).toContain('servidor em')
    const stopped = await g.target('a1', folder, p.id)
    expect(stopped.estado).toBe('parado')
    // o sleep filho morreu junto: nada do grupo continua
    const aliveGroup = () => {
      try {
        process.kill(-p.pid, 0)
        return true
      } catch {
        return false
      }
    }
    await wait(() => !aliveGroup())
    expect(aliveGroup()).toBe(false)
  })

  test('a process that ends on its own keeps its code; another agent cannot see it', async () => {
    const p = g.start({ agente: 'a1', pasta: folder, comando: 'echo fim; exit 3' })
    await wait(() => g.list('a1', folder).find((x) => x.id === p.id)?.estado === 'terminou')
    const x = g.list('a1', folder).find((y) => y.id === p.id)
    expect(x?.codigo).toBe(3)
    expect(g.list('a2', folder).some((y) => y.id === p.id)).toBe(false)
    expect(() => g.sees('a2', folder, p.id)).toThrow('does not exist')
  })

  test('after the program restarts, a process that died silently becomes lost', async () => {
    const p = g.start({ agente: 'a3', pasta: folder, comando: 'sleep 30' })
    process.kill(-p.pid, 'SIGKILL')
    await Bun.sleep(200)
    const fresh = new ProcessManager()
    await wait(() => fresh.list('a3', folder)[0]?.estado !== 'rodando')
    expect(['perdido', 'terminou']).toContain(fresh.list('a3', folder)[0]?.estado as string)
  })

  test('at most 6 running per agent', async () => {
    const ids = []
    for (let i = 0; i < 6; i++) ids.push(g.start({ agente: 'a4', pasta: folder, comando: 'sleep 30' }).id)
    expect(() => g.start({ agente: 'a4', pasta: folder, comando: 'sleep 30' })).toThrow('already 6')
    for (const id of ids) await g.target('a4', folder, id)
  })
})
