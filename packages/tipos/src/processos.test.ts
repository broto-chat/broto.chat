import { afterAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { GerenteDeProcessos, portasDaSaida } from './processos'
import { pastaTemporaria } from './temporaria'

const pasta = pastaTemporaria('broto-proc-')
afterAll(() => rmSync(pasta, { recursive: true, force: true }))
const espera = async (f: () => boolean, ms = 5000) => {
  for (let t = 0; t < ms && !f(); t += 50) await Bun.sleep(50)
}

describe('portasDaSaida', () => {
  test('finds announced ports, without stray numbers', () => {
    expect(
      portasDaSaida('  ➜  Local:   http://localhost:5173/\nListening on port 3000\nhttp://0.0.0.0:8080'),
    ).toEqual([3000, 5173, 8080])
    expect(portasDaSaida('compilou 12 módulos em 340 ms')).toEqual([])
  })
})

describe('GerenteDeProcessos', () => {
  const g = new GerenteDeProcessos({ ambiente: () => ({ PATH: process.env.PATH }) })

  test('runs in the background, reads output and ports, and stops the whole group', async () => {
    const p = g.inicia({
      agente: 'a1',
      pasta,
      nome: 'servidor',
      comando: 'echo "servidor em http://localhost:4321"; sleep 30 & wait',
    })
    expect(p.estado).toBe('rodando')
    await espera(() => g.ve('a1', pasta, p.id).saida.includes('4321'))
    const v = g.ve('a1', pasta, p.id)
    expect(v.portas).toEqual([4321])
    expect(v.saida).toContain('servidor em')
    const parado = await g.para('a1', pasta, p.id)
    expect(parado.estado).toBe('parado')
    // o sleep filho morreu junto: nada do grupo continua
    const grupoVivo = () => {
      try {
        process.kill(-p.pid, 0)
        return true
      } catch {
        return false
      }
    }
    await espera(() => !grupoVivo())
    expect(grupoVivo()).toBe(false)
  })

  test('a process that ends on its own keeps its code; another agent cannot see it', async () => {
    const p = g.inicia({ agente: 'a1', pasta, comando: 'echo fim; exit 3' })
    await espera(() => g.lista('a1', pasta).find((x) => x.id === p.id)?.estado === 'terminou')
    const x = g.lista('a1', pasta).find((y) => y.id === p.id)
    expect(x?.codigo).toBe(3)
    expect(g.lista('a2', pasta).some((y) => y.id === p.id)).toBe(false)
    expect(() => g.ve('a2', pasta, p.id)).toThrow('does not exist')
  })

  test('after the program restarts, a process that died silently becomes lost', async () => {
    const p = g.inicia({ agente: 'a3', pasta, comando: 'sleep 30' })
    process.kill(-p.pid, 'SIGKILL')
    await Bun.sleep(200)
    const novo = new GerenteDeProcessos()
    await espera(() => novo.lista('a3', pasta)[0]?.estado !== 'rodando')
    expect(['perdido', 'terminou']).toContain(novo.lista('a3', pasta)[0]?.estado as string)
  })

  test('at most 6 running per agent', async () => {
    const ids = []
    for (let i = 0; i < 6; i++) ids.push(g.inicia({ agente: 'a4', pasta, comando: 'sleep 30' }).id)
    expect(() => g.inicia({ agente: 'a4', pasta, comando: 'sleep 30' })).toThrow('already 6')
    for (const id of ids) await g.para('a4', pasta, id)
  })
})
