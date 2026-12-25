import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test'

const deviceVault = new Map<string, string>()

mock.module('react-native', () => ({ Platform: { OS: 'ios' }, AppState: {}, Animated: {} }))
mock.module('expo-secure-store', () => ({
  getItemAsync: async (k: string) => deviceVault.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => {
    deviceVault.set(k, v)
  },
  deleteItemAsync: async (k: string) => {
    deviceVault.delete(k)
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

const { save, readSaved } = await import('./vault')
const { start, enter } = await import('./session')
const { readState, change } = await import('./state')

const KEY = 'broto.sessao'
const saved = { base: 'https://broto.exemplo.com', sessao: 'sessao-do-app', workspaceId: 'w1' }
const fetchOriginal = globalThis.fetch
const localOriginal = globalThis.localStorage
const inLocal = new Map<string, string>()

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const useServer = (f: (url: string) => Response | Promise<Response>) => {
  globalThis.fetch = (async (u: string | URL | Request) => f(String(u))) as typeof fetch
}

const waitUntil = async (ok: () => boolean) => {
  for (let i = 0; i < 50 && !ok(); i++) await new Promise((r) => setTimeout(r, 2))
}

beforeEach(() => {
  deviceVault.clear()
  inLocal.clear()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => inLocal.get(k) ?? null,
      setItem: (k: string, v: string) => inLocal.set(k, v),
      removeItem: (k: string) => inLocal.delete(k),
    },
  })
  change((e) => ({ ...e, carregando: true }))
})

afterEach(() => {
  globalThis.fetch = fetchOriginal
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: localOriginal })
})

describe('device vault', () => {
  test('on the phone the session goes to the device vault, never to localStorage', async () => {
    await save(saved)
    expect(JSON.parse(deviceVault.get(KEY) ?? '{}')).toEqual(saved)
    expect(inLocal.size).toBe(0)
    expect(await readSaved()).toEqual(saved)
    await save(null)
    expect(deviceVault.has(KEY)).toBe(false)
  })

  test('a stored session that is incomplete or corrupted is not valid', async () => {
    deviceVault.set(KEY, JSON.stringify({ base: saved.base, sessao: saved.sessao }))
    expect(await readSaved()).toBeNull()
    deviceVault.set(KEY, '{nao e json')
    expect(await readSaved()).toBeNull()
  })
})

describe('session on opening the app', () => {
  test('offline, the session stays stored and the screen leaves loading', async () => {
    deviceVault.set(KEY, JSON.stringify(saved))
    useServer(() => {
      throw new TypeError('sem rede')
    })
    await start()
    expect(readState().carregando).toBe(false)
    expect(deviceVault.has(KEY)).toBe(true)
  })

  test('a session refused by the server (401) is erased from the vault', async () => {
    deviceVault.set(KEY, JSON.stringify(saved))
    useServer(() => reply(401, { erro: 'Entre de novo.' }))
    await start()
    await waitUntil(() => !deviceVault.has(KEY))
    expect(deviceVault.has(KEY)).toBe(false)
    expect(readState().cliente).toBeNull()
  })

  test('an account without a person leaves the phone and erases the session', async () => {
    deviceVault.set(KEY, JSON.stringify(saved))
    useServer((u) => reply(200, u.endsWith('/api/account') ? { pessoa: null, workspaces: [] } : {}))
    await start()
    expect(deviceVault.has(KEY)).toBe(false)
    expect(readState().cliente).toBeNull()
  })

  test('signing in by QR stores the received session in the device vault', async () => {
    const person = { id: 'p1', nome: 'Ana' }
    const workspace = { id: 'w1', nome: 'Time' }
    useServer((u) => {
      if (u.endsWith('/pair-phone/sign-in'))
        return reply(200, { sessao: 'sessao-nova', pessoa: person, workspaces: [workspace] })
      if (u.endsWith('/api/account')) return reply(200, { pessoa: person, workspaces: [workspace] })
      return reply(200, { workspace, agentes: [], conversas: [], aprovacoes: [] })
    })
    await enter({ base: saved.base, bilhete: `pc_${'a'.repeat(43)}` })
    expect(JSON.parse(deviceVault.get(KEY) ?? '{}')).toEqual({
      base: saved.base,
      sessao: 'sessao-nova',
      workspaceId: 'w1',
    })
    expect(inLocal.size).toBe(0)
  })
})
