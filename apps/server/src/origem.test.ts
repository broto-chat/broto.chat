import { describe, expect, test } from 'bun:test'
import { Banco } from '@broto/db'
import { CentralMaquinas } from './maquinas'

const cria = (permitida: boolean) => {
  const db = new Banco()
  let consultou = 0
  const original = db.pessoaDaSessao.bind(db)
  db.pessoaDaSessao = ((h: string) => {
    consultou++
    return original(h)
  }) as typeof db.pessoaDaSessao
  const central = new CentralMaquinas({
    db,
    avisa: () => {},
    enderecoInterno: () => 'http://localhost:3000',
    dataDir: '/tmp',
    origemPermitida: () => permitida,
  })
  return { central, consultou: () => consultou }
}

const pedido = (origem?: string) =>
  new Request('http://localhost:3000/api/w/w1/machines/m1/screen/a1', {
    headers: { cookie: 'broto_sessao=x', ...(origem ? { origin: origem } : {}) },
  })
// biome-ignore lint/suspicious/noExplicitAny: servidor de mentira, só importa o upgrade
const servidor = { upgrade: () => true } as any

describe('screen WebSocket checks the Origin', () => {
  test('Origin from another site is refused before looking at the session', () => {
    const { central, consultou } = cria(false)
    expect(central.upgrade(pedido('https://sitemalicioso.com'), servidor)).toBe(false)
    expect(consultou()).toBe(0)
  })

  test('accepted Origin goes on to the session check', () => {
    const { central, consultou } = cria(true)
    central.upgrade(pedido('http://localhost:3000'), servidor)
    expect(consultou()).toBe(1)
  })
})
