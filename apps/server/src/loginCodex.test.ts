import { afterAll, expect, test } from 'bun:test'
import { existsSync, rmSync } from 'node:fs'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import type { Executa } from './loginClaude'
import { ambienteDoCodex, LoginsCodex, leEnderecoECodigo, leStatusCodex } from './loginCodex'

const dir = pastaTemporaria('broto-login-codex-')
afterAll(() => rmSync(dir, { recursive: true, force: true }))

const SAIDA_DE_VERDADE = [
  '',
  'Welcome to Codex [v\x1b[90m0.179.0\x1b[0m]',
  "\x1b[90mOpenAI's command-line coding agent\x1b[0m",
  '',
  'Follow these steps to sign in with ChatGPT using device code authorization:',
  '',
  '1. Open this link in your browser and sign in to your account',
  '   \x1b[94mhttps://auth.openai.com/codex/device\x1b[0m',
  '',
  '2. Enter this one-time code \x1b[90m(expires in 15 minutes)\x1b[0m',
  '   \x1b[94mABCD-12345\x1b[0m',
].join('\n')

test('reads the address and the code from the output of codex login --device-auth', () => {
  expect(leEnderecoECodigo(SAIDA_DE_VERDADE)).toEqual({
    url: 'https://auth.openai.com/codex/device',
    codigo: 'ABCD-12345',
  })
  expect(leEnderecoECodigo('Welcome to Codex')).toBeNull()
})

test('status: logged in only with exit 0 and "Logged in"', () => {
  expect(leStatusCodex(0, 'Logged in using ChatGPT')).toEqual({
    logado: true,
    incerto: false,
    comChave: false,
  })
  expect(leStatusCodex(0, 'Logged in using an API key - sk-...')).toMatchObject({
    logado: true,
    comChave: true,
  })
  expect(leStatusCodex(1, 'Not logged in')).toMatchObject({ logado: false, incerto: false })
  expect(leStatusCodex(null, '')).toMatchObject({ logado: false, incerto: true })
})

test('the account environment uses its folder and drops the outside login', () => {
  process.env.OPENAI_API_KEY = 'chave-de-fora'
  try {
    const e = ambienteDoCodex('/dados/contas-ia/c1')
    expect(e.CODEX_HOME).toBe('/dados/contas-ia/c1')
    expect(e.OPENAI_API_KEY).toBeUndefined()
    expect(e.BROWSER).toBe('none')
  } finally {
    delete process.env.OPENAI_API_KEY
  }
})

function falso(o: { fimDoLogin?: number; status?: string; statusCodigo?: number } = {}) {
  const chamadas: string[][] = []
  let terminaLogin: (n: number) => void = () => {}
  const executa: Executa = (args) => {
    chamadas.push(args)
    if (args[1] === 'login' && args[2] === '--device-auth') {
      return {
        escreve: () => {},
        mata: () => terminaLogin(143),
        saida: () => SAIDA_DE_VERDADE,
        fim: new Promise<number>((ok) => {
          terminaLogin = ok
        }),
      }
    }
    return {
      escreve: () => {},
      mata: () => {},
      saida: () => o.status ?? 'Logged in using ChatGPT',
      fim: Promise.resolve(o.statusCodigo ?? 0),
    }
  }
  return { executa, chamadas, terminaLogin: (n: number) => terminaLogin(n) }
}

const espera = () => new Promise((ok) => setTimeout(ok, 20))

test('new sign-in: shows the code, is ready when codex finishes and the folder becomes the account one', async () => {
  const f = falso()
  let n = 0
  const l = new LoginsCodex({ bin: 'codex', dataDir: dir, novoId: () => `e${++n}`, executa: f.executa })
  const e = await l.comeca('ws1', 'p1', null)
  expect(e).toMatchObject({
    estado: 'esperando',
    codigo: 'ABCD-12345',
    url: 'https://auth.openai.com/codex/device',
  })
  expect(f.chamadas[0]).toEqual(['codex', 'login', '--device-auth'])
  f.terminaLogin(0)
  await espera()
  expect(l.entrada(e.id)?.estado).toBe('pronta')
  const pasta = l.fixaPasta(e.id, 'conta1')
  expect(pasta.endsWith('contas-ia/conta1')).toBe(true)
  expect(existsSync(pasta)).toBe(true)
})

test('login that ends with an error becomes a failure and the temporary folder disappears', async () => {
  const f = falso()
  const l = new LoginsCodex({ bin: 'codex', dataDir: dir, novoId: () => 'e9', executa: f.executa })
  const e = await l.comeca('ws1', 'p1', null)
  f.terminaLogin(1)
  await espera()
  expect(l.entrada(e.id)).toMatchObject({ estado: 'falhou' })
  expect(existsSync(e.pasta)).toBe(false)
})

test('codex that says it did not sign in becomes a failure even exiting with 0', async () => {
  const f = falso({ status: 'Not logged in', statusCodigo: 1 })
  const l = new LoginsCodex({ bin: 'codex', dataDir: dir, novoId: () => 'e10', executa: f.executa })
  const e = await l.comeca('ws1', 'p1', null)
  f.terminaLogin(0)
  await espera()
  expect(l.entrada(e.id)?.erro).toBe('Codex did not confirm the sign-in. Start again.')
})
