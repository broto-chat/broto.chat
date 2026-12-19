import { afterAll, beforeEach, describe, expect, test } from 'bun:test'
import { consultaSoLeitura, MAX_LINHAS } from './bancoLeitura'

const mensagem = (tipo: string, corpo: Buffer) => {
  const cabeca = Buffer.alloc(5)
  cabeca.write(tipo, 0)
  cabeca.writeInt32BE(corpo.length + 4, 1)
  return Buffer.concat([cabeca, corpo])
}
const texto = (x: string) => Buffer.from(`${x}\0`)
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
const prontoPara = (estado: string) => mensagem('Z', Buffer.from(estado))
const umaLinha = () =>
  Buffer.concat([
    mensagem(
      'T',
      Buffer.concat([int16(1), texto('n'), int32(0), int16(0), int32(23), int16(4), int32(-1), int16(0)]),
    ),
    mensagem('D', Buffer.concat([int16(1), int32(1), Buffer.from('1')])),
    mensagem('C', texto('SELECT 1')),
  ])
const erroDoPostgres = (m: string) =>
  mensagem('E', Buffer.concat([texto('SERROR'), texto('C42000'), texto(`M${m}`), Buffer.from([0])]))

const recebidas: string[] = []
let falhaCom: string | null = null
let estado = 'I'

const postgresFalso = Bun.listen({
  hostname: '127.0.0.1',
  port: 0,
  socket: {
    data(s, dados) {
      let b = Buffer.from(dados)
      const resposta: Buffer[] = []
      while (b.length) {
        if (b[0] === 0) {
          resposta.push(mensagem('R', int32(0)), prontoPara('I'))
          b = b.subarray(b.readInt32BE(0))
          continue
        }
        const tipo = String.fromCharCode(b[0] as number)
        const fim = 1 + b.readInt32BE(1)
        const q = b.subarray(5, fim).toString('utf8').replace(/\0$/, '')
        b = b.subarray(fim)
        if (tipo !== 'Q') continue
        recebidas.push(q)
        if (/^BEGIN/i.test(q)) estado = 'T'
        if (/^(COMMIT|ROLLBACK)/i.test(q)) estado = 'I'
        if (falhaCom && /^SELECT/i.test(q)) {
          resposta.push(erroDoPostgres(falhaCom))
          estado = 'E'
        } else if (/^SELECT/i.test(q)) resposta.push(umaLinha())
        else resposta.push(mensagem('C', texto(q.split(' ')[0]?.toUpperCase() ?? '')))
        resposta.push(prontoPara(estado))
      }
      if (resposta.length) s.write(Buffer.concat(resposta))
    },
  },
})
afterAll(() => postgresFalso.stop(true))

const endereco = (senha = 's') => `postgres://leitor:${senha}@127.0.0.1:${postgresFalso.port}/app`

beforeEach(() => {
  recebidas.length = 0
  falhaCom = null
})

describe('travas da consulta só de leitura, num Postgres de mentira', () => {
  test('a transação é READ ONLY e os tempos limite vêm antes de qualquer parte da consulta', async () => {
    const r = await consultaSoLeitura(endereco(), 'select n from t', { segundos: 3 })
    expect(r.linhas).toEqual([{ n: 1 }])
    expect(recebidas).toEqual([
      'BEGIN read only',
      'SET LOCAL statement_timeout = 3000',
      'SET LOCAL lock_timeout = 3000',
      'SET LOCAL idle_in_transaction_session_timeout = 8000',
      `SELECT * FROM (select n from t\n) AS consulta LIMIT ${MAX_LINHAS + 1}`,
      'COMMIT',
    ])
  })

  test('o tempo limite fica entre 1 e 60 segundos', async () => {
    await consultaSoLeitura(endereco(), 'select 1', { segundos: 999 })
    expect(recebidas[1]).toBe('SET LOCAL statement_timeout = 60000')
    recebidas.length = 0
    await consultaSoLeitura(endereco(), 'select 1', { segundos: 0 })
    expect(recebidas[1]).toBe('SET LOCAL statement_timeout = 1000')
  })

  test('consulta recusada nem chega ao banco', async () => {
    await expect(consultaSoLeitura(endereco(), 'DELETE FROM t')).rejects.toThrow('só consultas de leitura')
    expect(recebidas).toEqual([])
  })

  test('o erro do banco volta sem a senha nem o endereço do cofre', async () => {
    const comSenha = endereco('segredo%40grande')
    falhaCom = `falhou em ${comSenha} com a senha segredo@grande`
    const msg = await consultaSoLeitura(comSenha, 'select 1').catch((e: Error) => e.message)
    expect(msg).toContain('falhou em')
    expect(msg).not.toContain('segredo@grande')
    expect(msg).not.toContain('segredo%40grande')
    expect(msg).toContain('<endereço do cofre>')
    expect(msg).toContain('••••')
  })
})
