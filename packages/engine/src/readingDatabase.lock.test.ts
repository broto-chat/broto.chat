import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { MAX_LINES, readingOnlyQuery } from './readingDatabase'

const message = (type: string, body: Buffer) => {
  const head = Buffer.alloc(5)
  head.write(type, 0)
  head.writeInt32BE(body.length + 4, 1)
  return Buffer.concat([head, body])
}
const text = (x: string) => Buffer.from(`${x}\0`)
const int16 = (n: number) => {
  const b = Buffer.alloc(2)
  b.writeInt16BE(n)
  return b
}
const int32 = (n: number) => {
  const b = Buffer.alloc(4)
  b.writeInt32BE(n)
  return b
}
const readyFor = (state: string) => message('Z', Buffer.from(state))
const singleLine = () =>
  Buffer.concat([
    message(
      'T',
      Buffer.concat([int16(1), text('n'), int32(0), int16(0), int32(23), int16(4), int32(-1), int16(0)]),
    ),
    message('D', Buffer.concat([int16(1), int32(1), Buffer.from('1')])),
    message('C', text('SELECT 1')),
  ])
const postgresError = (m: string) =>
  message('E', Buffer.concat([text('SERROR'), text('C42000'), text(`M${m}`), Buffer.from([0])]))

const received: string[] = []
let failureWith: string | null = null
let state = 'I'

const fakePostgres = Bun.listen({
  hostname: '127.0.0.1',
  port: 0,
  socket: {
    data(s, data) {
      let b = Buffer.from(data)
      const response: Buffer[] = []
      while (b.length) {
        if (b[0] === 0) {
          response.push(message('R', int32(0)), readyFor('I'))
          b = b.subarray(b.readInt32BE(0))
          continue
        }
        const type = String.fromCharCode(b[0] as number)
        const end = 1 + b.readInt32BE(1)
        const q = b.subarray(5, end).toString('utf8').replace(/\0$/, '')
        b = b.subarray(end)
        if (type !== 'Q') continue
        received.push(q)
        if (/^BEGIN/i.test(q)) state = 'T'
        if (/^(COMMIT|ROLLBACK)/i.test(q)) state = 'I'
        if (failureWith && /^SELECT/i.test(q)) {
          response.push(postgresError(failureWith))
          state = 'E'
        } else if (/^SELECT/i.test(q)) response.push(singleLine())
        else response.push(message('C', text(q.split(' ')[0]?.toUpperCase() ?? '')))
        response.push(readyFor(state))
      }
      if (response.length) s.write(Buffer.concat(response))
    },
  },
})
afterAll(() => fakePostgres.stop(true))

const address = (password = 's') => `postgres://leitor:${password}@127.0.0.1:${fakePostgres.port}/app`

beforeEach(() => {
  received.length = 0
  failureWith = null
})

describe('read-only query locks, on a fake Postgres', () => {
  test('the transaction is READ ONLY and the timeouts come before any part of the query', async () => {
    const r = await readingOnlyQuery(address(), 'select n from t', { segundos: 3 })
    expect(r.linhas).toEqual([{ n: 1 }])
    expect(received).toEqual([
      'BEGIN read only',
      'SET LOCAL statement_timeout = 3000',
      'SET LOCAL lock_timeout = 3000',
      'SET LOCAL idle_in_transaction_session_timeout = 8000',
      `SELECT * FROM (select n from t\n) AS consulta LIMIT ${MAX_LINES + 1}`,
      'COMMIT',
    ])
  })

  test('o tempo limite fica entre 1 e 60 segundos', async () => {
    await readingOnlyQuery(address(), 'select 1', { segundos: 999 })
    expect(received[1]).toBe('SET LOCAL statement_timeout = 60000')
    received.length = 0
    await readingOnlyQuery(address(), 'select 1', { segundos: 0 })
    expect(received[1]).toBe('SET LOCAL statement_timeout = 1000')
  })

  test('a refused query does not even reach the database', async () => {
    await expect(readingOnlyQuery(address(), 'DELETE FROM t')).rejects.toThrow('read-only queries only')
    expect(received).toEqual([])
  })

  test('the database error comes back without the password or the vault address', async () => {
    const withPassword = address('segredo%40grande')
    failureWith = `falhou em ${withPassword} com a senha segredo@grande`
    const msg = await readingOnlyQuery(withPassword, 'select 1').catch((e: Error) => e.message)
    expect(msg).toContain('falhou em')
    expect(msg).not.toContain('segredo@grande')
    expect(msg).not.toContain('segredo%40grande')
    expect(msg).toContain('<vault address>')
    expect(msg).toContain('••••')
  })
})
