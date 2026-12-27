import { expect, test } from 'bun:test'
import { waitForServer } from './server-proof'

test('waits for the proofs server to answer, without a fixed sleep', async () => {
  const s = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => new Response('ok') })
  try {
    const t0 = performance.now()
    await waitForServer({ endereco: `http://127.0.0.1:${s.port}{route}` })
    expect(performance.now() - t0).toBeLessThan(1000)
  } finally {
    s.stop(true)
  }
})

test('gives up when the server exits before answering', async () => {
  const s = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => new Response('ok') })
  const port = s.port
  s.stop(true)
  const server = Bun.spawn(['bash', '-c', 'exit 3'])
  await expect(
    waitForServer({ endereco: `http://127.0.0.1:${port}{route}`, servidor: server, intervaloMs: 20 }),
  ).rejects.toThrow('exited with 3')
})

test('gives up at the limit when nobody answers', async () => {
  const s = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => new Response('ok') })
  const port = s.port
  s.stop(true)
  await expect(
    waitForServer({ endereco: `http://127.0.0.1:${port}`, limiteMs: 150, intervaloMs: 20 }),
  ).rejects.toThrow('did not answer')
})

test('a file address waits for nothing', async () => {
  await waitForServer({ endereco: 'apps/web/dist-demo/demo.html#{route}', limiteMs: 1 })
})
