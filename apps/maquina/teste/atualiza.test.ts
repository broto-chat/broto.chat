import { afterAll, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { VERSAO_PROTOCOLO } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { atualizaPrograma, confirmaInicio, destinoSeguro, restauraSeTravou } from '../src/atualiza'

const dir = pastaTemporaria('maquina-atualiza-')
afterAll(() => rmSync(dir, { recursive: true, force: true }))
const sha = (t: string) => createHash('sha256').update(t).digest('hex')

function servidor(js: string, manifesto: Record<string, unknown> = {}) {
  return Bun.serve({
    port: 0,
    fetch(req) {
      const u = new URL(req.url).pathname
      if (u === '/api/machine/program.json')
        return Response.json({ protocolo: VERSAO_PROTOCOLO, sha256: sha(js), ...manifesto })
      if (u === '/api/machine/program.js') return new Response(js)
      return new Response('x', { status: 404 })
    },
  })
}
const arquivo = (nome: string, conteudo: string) => {
  const a = join(dir, nome)
  writeFileSync(a, conteudo)
  return a
}

test('an old machine downloads the new program, swaps the file and restarts', async () => {
  const s = servidor('novo()')
  const a = arquivo('a.js', 'velho()')
  let reiniciou = 0
  const r = await atualizaPrograma({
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
  const s = servidor('igual()')
  const a = arquivo('b.js', 'igual()')
  let reiniciou = 0
  const r = await atualizaPrograma({
    servidor: `http://localhost:${s.port}`,
    arquivo: a,
    reinicia: () => reiniciou++,
  })
  s.stop(true)
  expect(r).toBe('igual')
  expect(reiniciou).toBe(0)
})

test('hash that does not match: keeps the current program', async () => {
  const s = servidor('adulterado()', { sha256: sha('outro()') })
  const a = arquivo('c.js', 'velho()')
  let reiniciou = 0
  const r = await atualizaPrograma({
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
  const s = servidor('novo()', { protocolo: VERSAO_PROTOCOLO - 1 })
  const a = arquivo('d.js', 'velho()')
  const r = await atualizaPrograma({ servidor: `http://localhost:${s.port}`, arquivo: a, reinicia: () => {} })
  s.stop(true)
  expect(r).toBe('ignorou')
  expect(readFileSync(a, 'utf8')).toBe('velho()')
})

test('does not loop: the same program is not tried twice', async () => {
  const s = servidor('novo()')
  const a = arquivo('e.js', 'velho()')
  const op = { servidor: `http://localhost:${s.port}`, arquivo: a, reinicia: () => {} }
  expect(await atualizaPrograma(op)).toBe('atualizou')
  writeFileSync(a, 'continua-diferente()')
  expect(await atualizaPrograma(op)).toBe('ignorou')
  s.stop(true)
})

test('no file or server down: ignores or fails without crashing', async () => {
  expect(
    await atualizaPrograma({
      servidor: 'http://localhost:1',
      arquivo: join(dir, 'nada.js'),
      reinicia: () => {},
    }),
  ).toBe('ignorou')
  const a = arquivo('f.js', 'x')
  expect(await atualizaPrograma({ servidor: 'http://localhost:1', arquivo: a, reinicia: () => {} })).toBe(
    'falhou',
  )
})

test('http server outside loopback: fetches nothing', async () => {
  const a = arquivo('g.js', 'velho()')
  let chamou = 0
  const busca = (async () => {
    chamou++
    return new Response('x')
  }) as unknown as typeof fetch
  const r = await atualizaPrograma({ servidor: 'http://exemplo.com', arquivo: a, reinicia: () => {}, busca })
  expect(r).toBe('ignorou')
  expect(chamou).toBe(0)
  expect(destinoSeguro('https://exemplo.com')).toBe(true)
  expect(destinoSeguro('http://127.0.0.1:4310')).toBe(true)
  expect(destinoSeguro('http://192.168.0.5')).toBe(false)
  expect(destinoSeguro('http://[::1]:4310')).toBe(true)
  expect(destinoSeguro('http://maquina.localhost')).toBe(true)
  expect(destinoSeguro('http://localhost.exemplo.com')).toBe(false)
  expect(destinoSeguro('ftp://x')).toBe(false)
  expect(destinoSeguro('lixo')).toBe(false)
})

test('both downloads refuse redirects', async () => {
  const a = arquivo('h.js', 'velho()')
  const modos: unknown[] = []
  const busca = (async (u: string, init?: RequestInit) => {
    modos.push(init?.redirect)
    if (u.endsWith('.json')) return Response.json({ protocolo: VERSAO_PROTOCOLO, sha256: sha('novo()') })
    return new Response('novo()')
  }) as unknown as typeof fetch
  await atualizaPrograma({ servidor: 'https://exemplo.com', arquivo: a, reinicia: () => {}, busca })
  expect(modos).toEqual(['error', 'error'])
})

test('swap keeps the previous one as a copy and leaves the program on probation', async () => {
  const s = servidor('novo()')
  const a = arquivo('f.js', 'velho()')
  await atualizaPrograma({ servidor: `http://localhost:${s.port}`, arquivo: a, reinicia: () => {} })
  s.stop(true)
  expect(readFileSync(a, 'utf8')).toBe('novo()')
  expect(readFileSync(`${a}.anterior`, 'utf8')).toBe('velho()')
  expect(existsSync(`${a}.novo`)).toBe(false)
  expect(readFileSync(`${a}.prova`, 'utf8')).toBe('trocado')
})

test('new program that hangs: on the second probation start the previous one is restored', () => {
  const a = arquivo('g.js', 'novo-ruim()')
  writeFileSync(`${a}.anterior`, 'velho()')
  writeFileSync(`${a}.prova`, 'trocado')
  writeFileSync(`${a}.tentado`, 'abc')
  expect(restauraSeTravou(a)).toBe(false) // primeira subida do novo
  expect(readFileSync(a, 'utf8')).toBe('novo-ruim()')
  expect(restauraSeTravou(a)).toBe(true) // travou antes de ligar
  expect(readFileSync(a, 'utf8')).toBe('velho()')
  expect(existsSync(`${a}.prova`)).toBe(false)
  expect(existsSync(`${a}.novo`)).toBe(false)
  expect(readFileSync(`${a}.tentado`, 'utf8')).toBe('abc')
  expect(restauraSeTravou(a)).toBe(false)
})

test('new program that started is confirmed and not restored', () => {
  const a = arquivo('h.js', 'novo-bom()')
  writeFileSync(`${a}.anterior`, 'velho()')
  writeFileSync(`${a}.prova`, 'iniciado')
  confirmaInicio(a)
  expect(restauraSeTravou(a)).toBe(false)
  expect(readFileSync(a, 'utf8')).toBe('novo-bom()')
})

test('without .anterior there is nothing to restore and the probation clears', () => {
  const a = arquivo('i.js', 'x()')
  writeFileSync(`${a}.prova`, 'iniciado')
  expect(restauraSeTravou(a)).toBe(false)
  expect(existsSync(`${a}.prova`)).toBe(false)
  expect(readFileSync(a, 'utf8')).toBe('x()')
})
