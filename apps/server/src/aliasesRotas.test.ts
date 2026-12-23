import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { caminhoAtual, caminhoLegado, ROTAS_RENOMEADAS } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = pastaTemporaria('broto-aliases-')
const METODOS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const
const SO_LEITURA_AUTENTICADA = [
  '/api/w/:ws/codex',
  '/api/w/:ws/claude-code',
  '/api/w/:ws/github-app',
  '/api/w/:ws/ai-accounts/claude',
  '/api/w/:ws/ai-accounts/codex',
  '/api/w/:ws/quick-conversation',
  '/api/account',
  '/api/server',
  '/api/system',
  '/api/push',
  '/api/sso',
  '/api/mcp',
]
const ROTAS_DE_WEBSOCKET = ['/api/machine/channel', '/api/machine/screen']

let app: ReturnType<typeof criaApp>
let cookie = ''
let ws = ''

beforeAll(async () => {
  app = criaApp({
    config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', CADASTRO_ABERTO: 'true' }),
    db: new Banco(),
    cifra: await criaCifra('a'.repeat(32)),
  })
  const r = await app.app.request('/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Ana', email: 'ana@x.com', senha: 'senha-bem-longa-1' }),
  })
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] as string
  ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id as string
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const concreto = (modelo: string, wsId: string) =>
  modelo
    .split('/')
    .map((s) => (s === ':ws' ? wsId : s.startsWith(':') ? 'inexistente' : s))
    .join('/')

const chama = async (metodo: string, caminho: string, comCookie: boolean) => {
  const parar = new AbortController()
  const r = await app.app.request(caminho, {
    method: metodo,
    headers: { 'content-type': 'application/json', ...(comCookie ? { cookie } : {}) },
    signal: parar.signal,
    ...(metodo === 'GET' ? {} : { body: '{}' }),
  })
  if (r.headers.get('content-type')?.includes('text/event-stream')) {
    parar.abort()
    return { r, status: r.status, corpo: '' }
  }
  return { r, status: r.status, corpo: await r.text() }
}

describe('caminhos em inglês e aliases em português', () => {
  test('a tabela não tem caminho repetido nem alias que colida com um caminho novo', () => {
    const novos = ROTAS_RENOMEADAS.map(([n]) => n)
    const antigos = ROTAS_RENOMEADAS.map(([, a]) => a)
    expect(new Set(novos).size).toBe(novos.length)
    expect(new Set(antigos).size).toBe(antigos.length)
    for (const n of novos) expect(caminhoAtual(concreto(n, 'w1'))).toBeNull()
    for (const [n, a] of ROTAS_RENOMEADAS) {
      expect(caminhoAtual(concreto(a, 'w1'))).toBe(concreto(n, 'w1'))
      expect(caminhoLegado(concreto(n, 'w1'))).toBe(concreto(a, 'w1'))
    }
  })

  test('os parâmetros ficam na mesma ordem e com os mesmos nomes', () => {
    const nomes = (c: string) => c.split('/').filter((s) => s.startsWith(':'))
    for (const [n, a] of ROTAS_RENOMEADAS) expect(nomes(n)).toEqual(nomes(a))
  })

  test('cada caminho novo existe no servidor', () => {
    const registradas = new Set(app.app.routes.map((x) => x.path))
    const faltando = ROTAS_RENOMEADAS.map(([n]) => n).filter(
      (n) => !ROTAS_DE_WEBSOCKET.includes(n) && !registradas.has(n),
    )
    expect(faltando).toEqual([])
  })

  test('nenhum caminho antigo continua registrado como rota própria', () => {
    const registradas = new Set(app.app.routes.map((x) => x.path))
    expect(ROTAS_RENOMEADAS.map(([, a]) => a).filter((a) => registradas.has(a))).toEqual([])
  })

  describe.each(ROTAS_RENOMEADAS.filter(([n]) => !ROTAS_DE_WEBSOCKET.includes(n)))(
    '%s <- %s',
    (novo, antigo) => {
      test('sem login: mesmo status e mesmo corpo em todos os métodos', async () => {
        for (const metodo of METODOS) {
          const a = await chama(metodo, concreto(novo, ws), false)
          const b = await chama(metodo, concreto(antigo, ws), false)
          expect([metodo, b.status, b.corpo]).toEqual([metodo, a.status, a.corpo])
        }
      })

      test('com login: mesmo status em cada método e só o antigo avisa que é obsoleto', async () => {
        const lerSo = SO_LEITURA_AUTENTICADA.some((p) => novo.startsWith(p))
        for (const metodo of lerSo ? (['GET'] as const) : METODOS) {
          const a = await chama(metodo, concreto(novo, ws), true)
          const b = await chama(metodo, concreto(antigo, ws), true)
          expect([metodo, b.status]).toEqual([metodo, a.status])
          expect(a.r.headers.get('deprecation')).toBeNull()
          expect(b.r.headers.get('deprecation')).toBe('true')
          expect(b.r.headers.get('link')).toContain(`rel="successor-version"`)
        }
      })
    },
  )
})
