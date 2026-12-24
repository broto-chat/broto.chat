import { afterAll, describe, expect, test } from 'bun:test'
import { CUT_NOTICE, readBoundedBody } from './boundedBody'

const server = Bun.serve({
  port: 0,
  fetch(req) {
    const path = new URL(req.url).pathname
    if (path === '/small') return new Response('olá mundo')
    if (path === '/declared') {
      return new Response('x'.repeat(5000), { headers: { 'content-length': '5000' } })
    }
    if (path === '/endless') {
      let stopped = false
      return new Response(
        new ReadableStream({
          pull(c) {
            if (stopped) return
            c.enqueue(new TextEncoder().encode('a'.repeat(1024)))
          },
          cancel() {
            stopped = true
          },
        }),
      )
    }
    return new Response('?', { status: 404 })
  },
})
afterAll(() => server.stop(true))
const at = (p: string) => `http://127.0.0.1:${server.port}${p}`

describe('readBoundedBody', () => {
  test('a small body comes whole', async () => {
    expect(await readBoundedBody(await fetch(at('/small')), 1000)).toEqual({ text: 'olá mundo', cut: false })
  })
  test('content-length above the cap is refused before reading', async () => {
    await expect(readBoundedBody(await fetch(at('/declared')), 1000)).rejects.toThrow('too large')
  })
  test('an endless body stops at the cap', async () => {
    const r = await readBoundedBody(await fetch(at('/endless')), 4096)
    expect(r.cut).toBe(true)
    expect(r.text.length).toBe(4096)
  })
  test('the cut does not break a multibyte letter', async () => {
    expect(await readBoundedBody(new Response('ééééé'), 5)).toEqual({ text: 'éé', cut: true })
  })
  test('the notice is short', () => {
    expect(CUT_NOTICE.length).toBeLessThan(60)
  })
})
