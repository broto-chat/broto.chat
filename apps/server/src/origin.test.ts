import { describe, expect, test } from 'bun:test'
import { Db } from '@broto/db'
import { CentralMachines } from './machines'

const create = (permitida: boolean) => {
  const db = new Db()
  let consultou = 0
  const original = db.sessionPerson.bind(db)
  db.sessionPerson = ((h: string) => {
    consultou++
    return original(h)
  }) as typeof db.sessionPerson
  const central = new CentralMachines({
    db,
    avisa: () => {},
    enderecoInterno: () => 'http://localhost:3000',
    dataDir: '/tmp',
    origemPermitida: () => permitida,
  })
  return { central, consultou: () => consultou }
}

const request = (origin?: string) =>
  new Request('http://localhost:3000/api/w/w1/machines/m1/screen/a1', {
    headers: { cookie: 'broto_sessao=x', ...(origin ? { origin: origin } : {}) },
  })
// biome-ignore lint/suspicious/noExplicitAny: servidor de mentira, só importa o upgrade
const server = { upgrade: () => true } as any

describe('screen WebSocket checks the Origin', () => {
  test('Origin from another site is refused before looking at the session', () => {
    const { central, consultou } = create(false)
    expect(central.upgrade(request('https://sitemalicioso.com'), server)).toBe(false)
    expect(consultou()).toBe(0)
  })

  test('accepted Origin goes on to the session check', () => {
    const { central, consultou } = create(true)
    central.upgrade(request('http://localhost:3000'), server)
    expect(consultou()).toBe(1)
  })
})
