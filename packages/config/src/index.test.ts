import { describe, expect, test } from 'bun:test'
import {
  buildInfo,
  config,
  localAddress,
  openRegistration,
  stdioConnections,
  thisOnlyComputer,
} from './index'

test('uses the defaults when nothing is given', () => {
  const c = config({})
  expect(c.PORT).toBe(3000)
  expect(c.NODE_ENV).toBe('development')
})

test('refuses a short secret', () => {
  expect(() => config({ BROTO_SECRET: 'curto' })).toThrow(/Invalid configuration/)
})

test('safe defaults: no trust, sign-up or passwordless entry by default', () => {
  const c = config({})
  expect(c.TRUST_PROXY).toBe(false)
  expect(c.ENTRAR_NESTE_COMPUTADOR).toBe('desligado')
  expect(c.CONTAS_IA_REDE_PRIVADA).toBe(false)
  expect(c.MEMORIA_EMBEDDINGS).toBe('desligado')
  expect(c.CONEXOES_REDE_INTERNA).toEqual([])
  expect(c.CADASTRO_ABERTO).toBeUndefined()
  expect(c.CONEXOES_STDIO).toBeUndefined()
  expect(c.APP_TOKEN).toBeUndefined()
  expect(c.METRICAS_TOKEN).toBeUndefined()
})

test('TRUST_PROXY only turns on with an explicit "true"', () => {
  expect(config({ TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true)
  expect(config({ TRUST_PROXY: 'false' }).TRUST_PROXY).toBe(false)
  expect(() => config({ TRUST_PROXY: '1' })).toThrow(/TRUST_PROXY/)
})

test('HOST listens on the whole network by default and accepts loopback', () => {
  expect(config({}).HOST).toBe('0.0.0.0')
  expect(thisOnlyComputer(config({}).HOST)).toBe(false)
  expect(thisOnlyComputer(config({ HOST: '127.0.0.1' }).HOST)).toBe(true)
})

test('secrets and tokens have at least 32 characters', () => {
  const short = 'a'.repeat(31)
  const good = 'a'.repeat(32)
  for (const name of ['BROTO_SECRET', 'BROTO_SECRET_NOVO', 'APP_TOKEN', 'METRICAS_TOKEN']) {
    expect(() => config({ [name]: short })).toThrow(new RegExp(`${name}: needs at least 32 characters`))
    expect(config({ [name]: good })[name as 'BROTO_SECRET']).toBe(good)
  }
})

test('CONEXOES_REDE_INTERNA becomes a lowercase host list, without empties', () => {
  expect(config({ CONEXOES_REDE_INTERNA: ' LocalHost:8765, ,10.0.0.7 ' }).CONEXOES_REDE_INTERNA).toEqual([
    'localhost:8765',
    '10.0.0.7',
  ])
})

describe('sign-up without invite', () => {
  test('no option: open only on a local address', () => {
    expect(openRegistration(config({ PUBLIC_URL: 'http://localhost:3000' }))).toBe(true)
    expect(openRegistration(config({ PUBLIC_URL: 'http://192.168.0.5:3000' }))).toBe(true)
    expect(openRegistration(config({ PUBLIC_URL: 'https://mac.exemplo.ts.net' }))).toBe(false)
    expect(openRegistration(config({ PUBLIC_URL: 'https://chat.empresa.com' }))).toBe(false)
  })

  test('the explicit option works both ways', () => {
    expect(
      openRegistration(config({ CADASTRO_ABERTO: 'true', PUBLIC_URL: 'https://chat.empresa.com' })),
    ).toBe(true)
    expect(openRegistration(config({ CADASTRO_ABERTO: 'false', PUBLIC_URL: 'http://localhost:3000' }))).toBe(
      false,
    )
  })
})

test('errors come out in English, one line per variable, without the value', () => {
  let msg = ''
  try {
    config({
      PORT: 'abc',
      BROTO_SECRET: 'curto',
      PUBLIC_URL: 'nao-e-url',
      TRUST_PROXY: 'talvez',
      SMTP_URL: 'http://u:senhasecreta@h',
    })
  } catch (e) {
    msg = (e as Error).message
  }
  expect(msg).toContain('- PORT: invalid value, expected a number')
  expect(msg).toContain('- BROTO_SECRET: needs at least 32 characters')
  expect(msg).toContain('- PUBLIC_URL: must be a full address')
  expect(msg).toContain('- TRUST_PROXY: use one of these values: true, false')
  expect(msg).toContain('- SMTP_URL: use smtp:// or smtps://')
  expect(msg).not.toContain('senhasecreta')
})

describe('enderecoLocal', () => {
  test('local', () => {
    for (const u of [
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://10.1.2.3',
      'http://192.168.0.5',
      'http://172.20.1.1',
      'http://mac.local',
    ])
      expect(localAddress(u)).toBe(true)
  })
  test('a host name that starts with a number is not local', () => {
    for (const u of [
      'https://10.empresa.com',
      'https://127.exemplo.com',
      'https://192.168.exemplo.com',
      'https://172.16.exemplo.com',
      'https://x.ts.net',
      'http://10.0.0.999',
      'http://172.32.0.1',
    ])
      expect(localAddress(u)).toBe(false)
  })
})

describe('connections by local command (#691)', () => {
  const using = (env: Record<string, string>) => stdioConnections(config(env))

  test('exposed server, no option: off', () => {
    expect(using({})).toBe(false)
    expect(using({ HOST: '0.0.0.0', PUBLIC_URL: 'http://localhost:3000' })).toBe(false)
    expect(using({ HOST: '192.168.0.10', PUBLIC_URL: 'http://192.168.0.10:3000' })).toBe(false)
  })

  test('loopback with an outside public address (tunnel): off', () => {
    expect(using({ HOST: '127.0.0.1', PUBLIC_URL: 'https://mac.exemplo.ts.net' })).toBe(false)
    expect(using({ HOST: '127.0.0.1', PUBLIC_URL: 'http://192.168.0.10:3000' })).toBe(false)
  })

  test('desktop app (loopback and local address): on', () => {
    expect(using({ HOST: '127.0.0.1', PUBLIC_URL: 'http://127.0.0.1:4310' })).toBe(true)
    expect(using({ HOST: 'localhost', PUBLIC_URL: 'http://localhost:3000' })).toBe(true)
    expect(using({ HOST: '::1', PUBLIC_URL: 'http://[::1]:3000' })).toBe(true)
  })

  test('the explicit option works both ways', () => {
    expect(using({ CONEXOES_STDIO: 'ligado' })).toBe(true)
    expect(using({ CONEXOES_STDIO: 'desligado', HOST: '127.0.0.1' })).toBe(false)
    expect(() => config({ CONEXOES_STDIO: 'sim' })).toThrow(/CONEXOES_STDIO/)
  })

  test('loopback is just this computer', () => {
    expect(thisOnlyComputer('127.0.0.1')).toBe(true)
    expect(thisOnlyComputer('127.1.2.3')).toBe(true)
    expect(thisOnlyComputer('[::1]')).toBe(true)
    expect(thisOnlyComputer('127.0.0.1.exemplo.com')).toBe(false)
    expect(thisOnlyComputer('10.0.0.1')).toBe(false)
    expect(thisOnlyComputer('0.0.0.0')).toBe(false)
  })
})

describe('infoDoBuild', () => {
  test('uses what the build embedded and cuts the commit to 7 characters', () => {
    expect(buildInfo({}, { commit: 'A1B2C3D4E5F6', data: '2026-12-14T10:00:00Z' })).toEqual({
      commit: 'a1b2c3d',
      data: '2026-12-14T10:00:00.000Z',
    })
  })

  test('with nothing embedded, reads the image variables', () => {
    expect(
      buildInfo({ BROTO_BUILD_COMMIT: 'abcdef1234', BROTO_BUILD_DATA: '2026-12-14T10:00:00Z' }, undefined),
    ).toMatchObject({ commit: 'abcdef1' })
  })

  test('with nothing, a strange commit or a bad date: null', () => {
    expect(buildInfo({}, undefined)).toBeNull()
    expect(buildInfo({}, { commit: 'indefinido', data: '2026-12-14T10:00:00Z' })).toBeNull()
    expect(buildInfo({}, { commit: 'abcdef1', data: 'x' })).toBeNull()
  })
})

describe('jobs at the same time', () => {
  test('the configured value wins; without it, 2 per GB from 4 to 50', async () => {
    const { simultaneousRuns: execucoesSimultaneas } = await import('./index')
    const gb = 1024 ** 3
    expect(execucoesSimultaneas(12, 64 * gb)).toBe(12)
    expect(execucoesSimultaneas(undefined, 1 * gb)).toBe(4)
    expect(execucoesSimultaneas(undefined, 8 * gb)).toBe(16)
    expect(execucoesSimultaneas(undefined, 64 * gb)).toBe(50)
  })
})
