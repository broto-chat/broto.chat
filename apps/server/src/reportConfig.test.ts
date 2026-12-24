import { describe, expect, test } from 'bun:test'
import { type Config, config } from '@broto/config'
import { reportConfig } from './reportConfig'

const secret = 'Qq7Ww6Ee'.repeat(5)

describe('configuration in the error report', () => {
  test('a setting nobody listed only shows that it is set', () => {
    const cfg = { ...config({}), AJUSTE_NOVO: 'valor livre', OUTRO_NOVO: 42 } as Config
    const r = reportConfig(cfg)
    expect(r.AJUSTE_NOVO).toBe('[definido]')
    expect(r.OUTRO_NOVO).toBe('[definido]')
  })

  test('keys, sender and internal hosts only show that they are set, and null when missing', () => {
    const r = reportConfig(
      config({
        APP_TOKEN: secret,
        BROTO_SECRET: secret,
        GOOGLE_CLIENT_ID: 'id-do-google',
        SMTP_DE: 'Ana <ana@exemplo.com>',
        CONEXOES_REDE_INTERNA: 'banco.interno',
      }),
    )
    for (const name of ['APP_TOKEN', 'BROTO_SECRET', 'GOOGLE_CLIENT_ID', 'SMTP_DE', 'CONEXOES_REDE_INTERNA'])
      expect(r[name]).toBe('[definido]')
    const missing = reportConfig(config({ ANTHROPIC_API_KEY: '' }))
    expect(missing.ANTHROPIC_API_KEY).toBeNull()
    expect(missing.CONEXOES_REDE_INTERNA).toBeNull()
  })

  test('the audit webhook never shows its address, not even a short one', () => {
    const r = reportConfig(config({ AUDITORIA_WEBHOOK_URL: 'https://hooks.exemplo.com/abc' }))
    expect(r.AUDITORIA_WEBHOOK_URL).toBe('[definido]')
  })

  test('addresses show only the host: no user, password, path or query', () => {
    const r = reportConfig(
      config({
        SMTP_URL: 'smtp://chave@smtp.exemplo.com:587',
        OPENAI_BASE_URL: 'https://ia.exemplo.com/chave-curta/v1?k=1',
        PUBLIC_URL: 'https://broto.exemplo.com',
      }),
    )
    expect(r.SMTP_URL).toBe('smtp://smtp.exemplo.com:587')
    expect(r.OPENAI_BASE_URL).toBe('https://ia.exemplo.com')
    expect(r.PUBLIC_URL).toBe('https://broto.exemplo.com')
  })

  test('folders go without the person name, and plain settings go as they are', () => {
    const r = reportConfig(config({ DATA_DIR: '/Users/anasouza/broto', PORT: '4000', CANAL: 'beta' }))
    expect(r.DATA_DIR).toBe('/Users/[pessoa]/broto')
    expect(r.PORT).toBe(4000)
    expect(r.CANAL).toBe('beta')
    expect(r.TRUST_PROXY).toBe(false)
  })
})
