import { afterAll, beforeAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

// app próprio: estourar o limite aqui não trava os outros testes de conta (#577)
const dir = temporaryFolder('broto-conta-limite-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '3' })
let app: ReturnType<typeof createApp>

beforeAll(async () => {
  app = createApp({ config: cfg, db: new Db(), cifra: await createCipher('y'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const navegador = () => {
  let cookie = ''
  return async (metodo: string, caminho: string, corpo?: unknown) => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    return { status: r.status, retry: r.headers.get('retry-after') }
  }
}

test('changing the password and turning off 2FA go through the attempt limit', async () => {
  const eu = navegador()
  const cad = await eu('POST', '/api/account/signup', {
    nome: 'Rita Lopes',
    email: 'rita@ex.com',
    senha: '12345678',
  })
  expect(cad.status).toBe(201)
  for (let k = 0; k < 3; k++)
    expect(
      (await eu('POST', '/api/account/password', { atual: `errada${k}00`, nova: 'qualquer123' })).status,
    ).toBe(403)
  // com a conta no limite, nem a senha certa passa: sessão roubada não testa senhas sem espera
  const certa = await eu('POST', '/api/account/password', { atual: '12345678', nova: 'novasenha3' })
  expect(certa.status).toBe(429)
  expect(Number(certa.retry)).toBeGreaterThan(0)
  expect((await eu('POST', '/api/account/two-factor/disable', { senha: '12345678' })).status).toBe(429)
  // e o login da mesma conta também espera
  expect(
    (await navegador()('POST', '/api/account/sign-in', { email: 'rita@ex.com', senha: '12345678' })).status,
  ).toBe(429)
})
