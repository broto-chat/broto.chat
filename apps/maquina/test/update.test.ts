import { afterAll, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PROTOCOL_VERSION } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { confirmStart, restoreIfStuck, safeDestination, updateProgram } from '../src/update'

const dir = temporaryFolder('maquina-atualiza-')
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const sha = (t: string) => createHash('sha256').update(t).digest('hex')

function server(js: string, manifesto: Record<string, unknown> = {}) {
  return Bun.serve({
    port: 0,
    fetch(req) {
      const u = new URL(req.url).pathname
      if (u === '/api/machine/program.json')
        return Response.json({ protocolo: PROTOCOL_VERSION, sha256: sha(js), ...manifesto })
      if (u === '/api/machine/program.js') return new Response(js)
      return new Response('x', { status: 404 })
    },
  })
}
const file = (name: string, content: string) => {
  const a = join(dir, name)
  writeFileSync(a, content)
  return a
}

test('an old machine downloads the new program, swaps the file and restarts', async () => {
  const s = server('novo()')
  const a = file('a.js', 'velho()')
  let reiniciou = 0
  const r = await updateProgram({
    servidor: `http://localhost:${s.port}`,
    arquivo: a,
    reinicia: () => reiniciou++,
  })
  s.stop(true)
  expect(r).toBe('atualizou')
  expect(reiniciou).toBe(1)
  expect(readFileSync(a, 'utf8')).toBe('novo()')
  expect(readFileSync(`${a}.anterior`, 'utf8')).toBe('velho()')
})

test('same program: does nothing', async () => {
  const s = server('igual()')
  const a = file('b.js', 'igual()')
  let reiniciou = 0
  const r = await updateProgram({
    servidor: `http://localhost:${s.port}`,
    arquivo: a,
    reinicia: () => reiniciou++,
  })
  s.stop(true)
  expect(r).toBe('igual')
  expect(reiniciou).toBe(0)
})

test('hash that does not match: keeps the current program', async () => {
  const s = server('adulterado()', { sha256: sha('outro()') })
  const a = file('c.js', 'velho()')
  let reiniciou = 0
  const r = await updateProgram({
    servidor: `http://localhost:${s.port}`,
    arquivo: a,
    reinicia: () => reiniciou++,
  })
  s.stop(true)
  expect(r).toBe('falhou')
  expect(reiniciou).toBe(0)
  expect(readFileSync(a, 'utf8')).toBe('velho()')
  expect(existsSync(`${a}.anterior`)).toBe(false)
})

test("protocol older than the machine's: does not roll back", async () => {
  const s = server('novo()', { protocolo: PROTOCOL_VERSION - 1 })
  const a = file('d.js', 'velho()')
  const r = await updateProgram({ servidor: `http://localhost:${s.port}`, arquivo: a, reinicia: () => {} })
  s.stop(true)
  expect(r).toBe('ignorou')
  expect(readFileSync(a, 'utf8')).toBe('velho()')
})

test('does not loop: the same program is not tried twice', async () => {
  const s = server('novo()')
  const a = file('e.js', 'velho()')
  const op = { servidor: `http://localhost:${s.port}`, arquivo: a, reinicia: () => {} }
  expect(await updateProgram(op)).toBe('atualizou')
  writeFileSync(a, 'continua-diferente()')
  expect(await updateProgram(op)).toBe('ignorou')
  s.stop(true)
})

test('no file or server down: ignores or fails without crashing', async () => {
  expect(
    await updateProgram({
      servidor: 'http://localhost:1',
      arquivo: join(dir, 'nada.js'),
      reinicia: () => {},
    }),
  ).toBe('ignorou')
  const a = file('f.js', 'x')
  expect(await updateProgram({ servidor: 'http://localhost:1', arquivo: a, reinicia: () => {} })).toBe(
    'falhou',
  )
})

test('http server outside loopback: fetches nothing', async () => {
  const a = file('g.js', 'velho()')
  let called = 0
  const search = (async () => {
    called++
    return new Response('x')
  }) as unknown as typeof fetch
  const r = await updateProgram({
    servidor: 'http://exemplo.com',
    arquivo: a,
    reinicia: () => {},
    busca: search,
  })
  expect(r).toBe('ignorou')
  expect(called).toBe(0)
  expect(safeDestination('https://exemplo.com')).toBe(true)
  expect(safeDestination('http://127.0.0.1:4310')).toBe(true)
  expect(safeDestination('http://192.168.0.5')).toBe(false)
  expect(safeDestination('http://[::1]:4310')).toBe(true)
  expect(safeDestination('http://maquina.localhost')).toBe(true)
  expect(safeDestination('http://localhost.exemplo.com')).toBe(false)
  expect(safeDestination('ftp://x')).toBe(false)
  expect(safeDestination('lixo')).toBe(false)
})

test('both downloads refuse redirects', async () => {
  const a = file('h.js', 'velho()')
  const modes: unknown[] = []
  const search = (async (u: string, init?: RequestInit) => {
    modes.push(init?.redirect)
    if (u.endsWith('.json')) return Response.json({ protocolo: PROTOCOL_VERSION, sha256: sha('novo()') })
    return new Response('novo()')
  }) as unknown as typeof fetch
  await updateProgram({ servidor: 'https://exemplo.com', arquivo: a, reinicia: () => {}, busca: search })
  expect(modes).toEqual(['error', 'error'])
})

test('swap keeps the previous one as a copy and leaves the program on probation', async () => {
  const s = server('novo()')
  const a = file('f.js', 'velho()')
  await updateProgram({ servidor: `http://localhost:${s.port}`, arquivo: a, reinicia: () => {} })
  s.stop(true)
  expect(readFileSync(a, 'utf8')).toBe('novo()')
  expect(readFileSync(`${a}.anterior`, 'utf8')).toBe('velho()')
  expect(existsSync(`${a}.novo`)).toBe(false)
  expect(readFileSync(`${a}.prova`, 'utf8')).toBe('trocado')
})

test('new program that hangs: on the second probation start the previous one is restored', () => {
  const a = file('g.js', 'novo-ruim()')
  writeFileSync(`${a}.anterior`, 'velho()')
  writeFileSync(`${a}.prova`, 'trocado')
  writeFileSync(`${a}.tentado`, 'abc')
  expect(restoreIfStuck(a)).toBe(false) // primeira subida do novo
  expect(readFileSync(a, 'utf8')).toBe('novo-ruim()')
  expect(restoreIfStuck(a)).toBe(true) // travou antes de ligar
  expect(readFileSync(a, 'utf8')).toBe('velho()')
  expect(existsSync(`${a}.prova`)).toBe(false)
  expect(existsSync(`${a}.novo`)).toBe(false)
  expect(readFileSync(`${a}.tentado`, 'utf8')).toBe('abc')
  expect(restoreIfStuck(a)).toBe(false)
})

test('new program that started is confirmed and not restored', () => {
  const a = file('h.js', 'novo-bom()')
  writeFileSync(`${a}.anterior`, 'velho()')
  writeFileSync(`${a}.prova`, 'iniciado')
  confirmStart(a)
  expect(restoreIfStuck(a)).toBe(false)
  expect(readFileSync(a, 'utf8')).toBe('novo-bom()')
})

test('without .anterior there is nothing to restore and the probation clears', () => {
  const a = file('i.js', 'x()')
  writeFileSync(`${a}.prova`, 'iniciado')
  expect(restoreIfStuck(a)).toBe(false)
  expect(existsSync(`${a}.prova`)).toBe(false)
  expect(readFileSync(a, 'utf8')).toBe('x()')
})
