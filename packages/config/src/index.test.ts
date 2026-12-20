import { describe, expect, test } from 'bun:test'
import { cadastroAberto, conexoesStdio, config, enderecoLocal, infoDoBuild, soEsteComputador } from './index'

test('usa os padrões quando nada é informado', () => {
  const c = config({})
  expect(c.PORT).toBe(3000)
  expect(c.NODE_ENV).toBe('development')
})

test('recusa um segredo curto', () => {
  expect(() => config({ BROTO_SECRET: 'curto' })).toThrow(/Configuração inválida/)
})

test('padrões seguros: nada de confiança, cadastro ou entrada sem senha por omissão', () => {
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

test('TRUST_PROXY só liga com "true" explícito', () => {
  expect(config({ TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true)
  expect(config({ TRUST_PROXY: 'false' }).TRUST_PROXY).toBe(false)
  expect(() => config({ TRUST_PROXY: '1' })).toThrow(/TRUST_PROXY/)
})

test('HOST escuta a rede toda por padrão e aceita loopback', () => {
  expect(config({}).HOST).toBe('0.0.0.0')
  expect(soEsteComputador(config({}).HOST)).toBe(false)
  expect(soEsteComputador(config({ HOST: '127.0.0.1' }).HOST)).toBe(true)
})

test('segredos e tokens têm no mínimo 32 caracteres', () => {
  const curto = 'a'.repeat(31)
  const bom = 'a'.repeat(32)
  for (const nome of ['BROTO_SECRET', 'BROTO_SECRET_NOVO', 'APP_TOKEN', 'METRICAS_TOKEN']) {
    expect(() => config({ [nome]: curto })).toThrow(
      new RegExp(`${nome}: precisa de pelo menos 32 caracteres`),
    )
    expect(config({ [nome]: bom })[nome as 'BROTO_SECRET']).toBe(bom)
  }
})

test('CONEXOES_REDE_INTERNA vira lista de hosts em minúsculas, sem vazios', () => {
  expect(config({ CONEXOES_REDE_INTERNA: ' LocalHost:8765, ,10.0.0.7 ' }).CONEXOES_REDE_INTERNA).toEqual([
    'localhost:8765',
    '10.0.0.7',
  ])
})

describe('cadastro sem convite', () => {
  test('sem opção: aberto só em endereço local', () => {
    expect(cadastroAberto(config({ PUBLIC_URL: 'http://localhost:3000' }))).toBe(true)
    expect(cadastroAberto(config({ PUBLIC_URL: 'http://192.168.0.5:3000' }))).toBe(true)
    expect(cadastroAberto(config({ PUBLIC_URL: 'https://mac.exemplo.ts.net' }))).toBe(false)
    expect(cadastroAberto(config({ PUBLIC_URL: 'https://chat.empresa.com' }))).toBe(false)
  })

  test('a opção explícita vale nos dois sentidos', () => {
    expect(cadastroAberto(config({ CADASTRO_ABERTO: 'true', PUBLIC_URL: 'https://chat.empresa.com' }))).toBe(
      true,
    )
    expect(cadastroAberto(config({ CADASTRO_ABERTO: 'false', PUBLIC_URL: 'http://localhost:3000' }))).toBe(
      false,
    )
  })
})

test('erros saem em português, uma linha por variável, sem o valor', () => {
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
  expect(msg).toContain('- PORT: valor inválido, esperava um número')
  expect(msg).toContain('- BROTO_SECRET: precisa de pelo menos 32 caracteres')
  expect(msg).toContain('- PUBLIC_URL: precisa ser um endereço completo')
  expect(msg).toContain('- TRUST_PROXY: use um destes valores: true, false')
  expect(msg).toContain('- SMTP_URL: use smtp:// ou smtps://')
  expect(msg).not.toContain('senhasecreta')
})

describe('enderecoLocal', () => {
  test('locais', () => {
    for (const u of [
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://10.1.2.3',
      'http://192.168.0.5',
      'http://172.20.1.1',
      'http://mac.local',
    ])
      expect(enderecoLocal(u)).toBe(true)
  })
  test('nome de host que começa com número não é local', () => {
    for (const u of [
      'https://10.empresa.com',
      'https://127.exemplo.com',
      'https://192.168.exemplo.com',
      'https://172.16.exemplo.com',
      'https://x.ts.net',
      'http://10.0.0.999',
      'http://172.32.0.1',
    ])
      expect(enderecoLocal(u)).toBe(false)
  })
})

describe('conexões por comando local (#691)', () => {
  const com = (env: Record<string, string>) => conexoesStdio(config(env))

  test('servidor exposto, sem opção: desligadas', () => {
    expect(com({})).toBe(false)
    expect(com({ HOST: '0.0.0.0', PUBLIC_URL: 'http://localhost:3000' })).toBe(false)
    expect(com({ HOST: '192.168.0.10', PUBLIC_URL: 'http://192.168.0.10:3000' })).toBe(false)
  })

  test('loopback com endereço público de fora (túnel): desligadas', () => {
    expect(com({ HOST: '127.0.0.1', PUBLIC_URL: 'https://mac.exemplo.ts.net' })).toBe(false)
    expect(com({ HOST: '127.0.0.1', PUBLIC_URL: 'http://192.168.0.10:3000' })).toBe(false)
  })

  test('app de computador (loopback e endereço local): ligadas', () => {
    expect(com({ HOST: '127.0.0.1', PUBLIC_URL: 'http://127.0.0.1:4310' })).toBe(true)
    expect(com({ HOST: 'localhost', PUBLIC_URL: 'http://localhost:3000' })).toBe(true)
    expect(com({ HOST: '::1', PUBLIC_URL: 'http://[::1]:3000' })).toBe(true)
  })

  test('a opção explícita vale nos dois sentidos', () => {
    expect(com({ CONEXOES_STDIO: 'ligado' })).toBe(true)
    expect(com({ CONEXOES_STDIO: 'desligado', HOST: '127.0.0.1' })).toBe(false)
    expect(() => config({ CONEXOES_STDIO: 'sim' })).toThrow(/CONEXOES_STDIO/)
  })

  test('loopback é só este computador', () => {
    expect(soEsteComputador('127.0.0.1')).toBe(true)
    expect(soEsteComputador('127.1.2.3')).toBe(true)
    expect(soEsteComputador('[::1]')).toBe(true)
    expect(soEsteComputador('127.0.0.1.exemplo.com')).toBe(false)
    expect(soEsteComputador('10.0.0.1')).toBe(false)
    expect(soEsteComputador('0.0.0.0')).toBe(false)
  })
})

describe('infoDoBuild', () => {
  test('usa o que a compilação embutiu e corta o commit em 7 caracteres', () => {
    expect(infoDoBuild({}, { commit: 'A1B2C3D4E5F6', data: '2026-12-14T10:00:00Z' })).toEqual({
      commit: 'a1b2c3d',
      data: '2026-12-14T10:00:00.000Z',
    })
  })

  test('sem embutido, lê as variáveis da imagem', () => {
    expect(
      infoDoBuild({ BROTO_BUILD_COMMIT: 'abcdef1234', BROTO_BUILD_DATA: '2026-12-14T10:00:00Z' }, undefined),
    ).toMatchObject({ commit: 'abcdef1' })
  })

  test('sem nada, commit estranho ou data ruim: null', () => {
    expect(infoDoBuild({}, undefined)).toBeNull()
    expect(infoDoBuild({}, { commit: 'indefinido', data: '2026-12-14T10:00:00Z' })).toBeNull()
    expect(infoDoBuild({}, { commit: 'abcdef1', data: 'x' })).toBeNull()
  })
})

describe('trabalhos ao mesmo tempo', () => {
  test('o configurado vale; sem ele, 2 por GB de 4 a 50', async () => {
    const { execucoesSimultaneas } = await import('./index')
    const gb = 1024 ** 3
    expect(execucoesSimultaneas(12, 64 * gb)).toBe(12)
    expect(execucoesSimultaneas(undefined, 1 * gb)).toBe(4)
    expect(execucoesSimultaneas(undefined, 8 * gb)).toBe(16)
    expect(execucoesSimultaneas(undefined, 64 * gb)).toBe(50)
  })
})
