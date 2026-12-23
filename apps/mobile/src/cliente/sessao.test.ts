import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test'

const cofreDoAparelho = new Map<string, string>()

mock.module('react-native', () => ({ Platform: { OS: 'ios' }, AppState: {}, Animated: {} }))
mock.module('expo-secure-store', () => ({
  getItemAsync: async (k: string) => cofreDoAparelho.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => {
    cofreDoAparelho.set(k, v)
  },
  deleteItemAsync: async (k: string) => {
    cofreDoAparelho.delete(k)
  },
}))
mock.module('expo-device', () => ({ isDevice: false, manufacturer: 'Teste', modelName: 'Fone' }))
mock.module('expo-constants', () => ({ default: {} }))
mock.module('expo-router', () => ({ router: { push: () => {} } }))
mock.module('expo-notifications', () => ({ setNotificationHandler: () => {} }))
mock.module('react-native-sse', () => ({
  default: class {
    addEventListener() {}
    removeAllEventListeners() {}
    close() {}
  },
}))

const { guarda, leGuardado } = await import('./cofre')
const { comeca, entra } = await import('./sessao')
const { leEstado, muda } = await import('./estado')

const CHAVE = 'broto.sessao'
const guardado = { base: 'https://broto.exemplo.com', sessao: 'sessao-do-app', workspaceId: 'w1' }
const fetchOriginal = globalThis.fetch
const localOriginal = globalThis.localStorage
const noLocal = new Map<string, string>()

const responde = (status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } })

const usaServidor = (f: (url: string) => Response | Promise<Response>) => {
  globalThis.fetch = (async (u: string | URL | Request) => f(String(u))) as typeof fetch
}

const esperaAte = async (ok: () => boolean) => {
  for (let i = 0; i < 50 && !ok(); i++) await new Promise((r) => setTimeout(r, 2))
}

beforeEach(() => {
  cofreDoAparelho.clear()
  noLocal.clear()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => noLocal.get(k) ?? null,
      setItem: (k: string, v: string) => noLocal.set(k, v),
      removeItem: (k: string) => noLocal.delete(k),
    },
  })
  muda((e) => ({ ...e, carregando: true }))
})

afterEach(() => {
  globalThis.fetch = fetchOriginal
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: localOriginal })
})

describe('device vault', () => {
  test('on the phone the session goes to the device vault, never to localStorage', async () => {
    await guarda(guardado)
    expect(JSON.parse(cofreDoAparelho.get(CHAVE) ?? '{}')).toEqual(guardado)
    expect(noLocal.size).toBe(0)
    expect(await leGuardado()).toEqual(guardado)
    await guarda(null)
    expect(cofreDoAparelho.has(CHAVE)).toBe(false)
  })

  test('a stored session that is incomplete or corrupted is not valid', async () => {
    cofreDoAparelho.set(CHAVE, JSON.stringify({ base: guardado.base, sessao: guardado.sessao }))
    expect(await leGuardado()).toBeNull()
    cofreDoAparelho.set(CHAVE, '{nao e json')
    expect(await leGuardado()).toBeNull()
  })
})

describe('session on opening the app', () => {
  test('offline, the session stays stored and the screen leaves loading', async () => {
    cofreDoAparelho.set(CHAVE, JSON.stringify(guardado))
    usaServidor(() => {
      throw new TypeError('sem rede')
    })
    await comeca()
    expect(leEstado().carregando).toBe(false)
    expect(cofreDoAparelho.has(CHAVE)).toBe(true)
  })

  test('a session refused by the server (401) is erased from the vault', async () => {
    cofreDoAparelho.set(CHAVE, JSON.stringify(guardado))
    usaServidor(() => responde(401, { erro: 'Entre de novo.' }))
    await comeca()
    await esperaAte(() => !cofreDoAparelho.has(CHAVE))
    expect(cofreDoAparelho.has(CHAVE)).toBe(false)
    expect(leEstado().cliente).toBeNull()
  })

  test('an account without a person leaves the phone and erases the session', async () => {
    cofreDoAparelho.set(CHAVE, JSON.stringify(guardado))
    usaServidor((u) => responde(200, u.endsWith('/api/account') ? { pessoa: null, workspaces: [] } : {}))
    await comeca()
    expect(cofreDoAparelho.has(CHAVE)).toBe(false)
    expect(leEstado().cliente).toBeNull()
  })

  test('signing in by QR stores the received session in the device vault', async () => {
    const pessoa = { id: 'p1', nome: 'Ana' }
    const workspace = { id: 'w1', nome: 'Time' }
    usaServidor((u) => {
      if (u.endsWith('/pair-phone/sign-in'))
        return responde(200, { sessao: 'sessao-nova', pessoa, workspaces: [workspace] })
      if (u.endsWith('/api/account')) return responde(200, { pessoa, workspaces: [workspace] })
      return responde(200, { workspace, agentes: [], conversas: [], aprovacoes: [] })
    })
    await entra({ base: guardado.base, bilhete: `pc_${'a'.repeat(43)}` })
    expect(JSON.parse(cofreDoAparelho.get(CHAVE) ?? '{}')).toEqual({
      base: guardado.base,
      sessao: 'sessao-nova',
      workspaceId: 'w1',
    })
    expect(noLocal.size).toBe(0)
  })
})
