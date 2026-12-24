import { describe, expect, test } from 'bun:test'
import { argsWithoutSecret, configWithoutSecret, describeError, redact, urlWithoutSecret } from './safeLog'

const fake = (n: number) => 'x'.repeat(n)

describe('safe log', () => {
  test('hides tokens, passwords and headers', () => {
    const v = fake(20)
    expect(redact(`falhou com Authorization: Bearer ${v}`)).not.toContain(v)
    expect(redact(`token=${v}`)).toBe('token=[oculto]')
    expect(redact(`{"password":"${v}"}`)).not.toContain(v)
    expect(redact(`chave sk-${v}`)).not.toContain(v)
  })

  test('hides user and password in addresses', () => {
    const t = redact('conexão smtp://usuario:minhasenha@smtp.exemplo.com:587 recusada')
    expect(t).not.toContain('minhasenha')
    expect(t).toContain('smtp.exemplo.com')
  })

  test('hides bot token, fine-grained GitHub token and Google key', () => {
    const bot = `123456789:${fake(35)}`
    const t = redact(`POST https://api.telegram.org/bot${bot}/sendMessage falhou`)
    expect(t).not.toContain(bot)
    expect(t).toContain('api.telegram.org')
    const pat = `github_pat_${fake(40)}`
    expect(redact(`git falhou com ${pat}`)).not.toContain(pat)
    const google = `AIza${fake(35)}`
    expect(redact(`?key=${google}&q=1`)).not.toContain(google)
    expect(redact(`chave ${google} recusada`)).not.toContain(google)
  })

  test('keeps plain text', () => {
    expect(redact('canal não encontrado')).toBe('canal não encontrado')
  })

  test('describes errors, texts and objects without secrets', () => {
    const v = fake(12)
    expect(describeError(new Error(`APP_TOKEN=${v} inválido`))).not.toContain(v)
    expect(describeError(`secret: ${v}`)).toBe('secret: [oculto]')
    expect(describeError({ senha: 'a', token: v })).not.toContain(v)
  })
})

describe('connection audit (#678)', () => {
  test('urlWithoutSecret removes user, password and parameter values', () => {
    expect(urlWithoutSecret('https://u:s3nh4@host.com/mcp?api_key=abc&x=1#frag')).toBe(
      'https://host.com/mcp?api_key=[oculto]&x=[oculto]',
    )
    expect(urlWithoutSecret('https://host.com/mcp')).toBe('https://host.com/mcp')
    expect(urlWithoutSecret('não é url token=abc123')).not.toContain('abc123')
  })

  test('argsWithoutSecret hides the value of sensitive options and keys', () => {
    expect(
      argsWithoutSecret(['--token', 'a1', '--password=b2', 'API_KEY=c3', '--senha', 'd4', '-v', 'livre']),
    ).toEqual([
      '--token',
      '[oculto]',
      '--password=[oculto]',
      'API_KEY=[oculto]',
      '--senha',
      '[oculto]',
      '-v',
      'livre',
    ])
    expect(argsWithoutSecret(['--x', 'brt_abcdef'])).toEqual(['--x', '[oculto]'])
    expect(
      argsWithoutSecret([
        '--access-token',
        'a',
        '--api-token',
        'b',
        '--client-secret',
        'c',
        '--bearer',
        'd',
        '--porta',
        '1',
      ]),
    ).toEqual([
      '--access-token',
      '[oculto]',
      '--api-token',
      '[oculto]',
      '--client-secret',
      '[oculto]',
      '--bearer',
      '[oculto]',
      '--porta',
      '1',
    ])
  })

  test('urlWithoutSecret hides a token in the path', () => {
    expect(urlWithoutSecret('https://h.com/mcp/a1b2c3d4e5f6g7h8i9j0k1')).toBe('https://h.com/mcp/[oculto]')
    expect(urlWithoutSecret('https://h.com/api/v1/servidor-mcp')).toBe('https://h.com/api/v1/servidor-mcp')
  })

  test('argsWithoutSecret runs in linear time with long input', () => {
    const long = 'key'.repeat(20000)
    const start = performance.now()
    const output = argsWithoutSecret([`${long}!`, `--${long}!`, `${long}!=x`, `--${long}=x`])
    redact(`${'a'.repeat(60000)}!`)
    urlWithoutSecret(`https://h.com/${long}!?${long}=1`)
    expect(performance.now() - start).toBeLessThan(50)
    expect(output[3]).toBe(`--${long}=[oculto]`)
  })
})

describe('what redaction covers', () => {
  test('Basic, machine token and provider keys disappear', () => {
    const v = fake(20)
    expect(redact(`cabeçalho Basic ${v}`)).toBe('cabeçalho Basic [oculto]')
    expect(redact(`máquina bm_${v} conectou`)).toBe('máquina [oculto] conectou')
    for (const key of [`ghp_${v}`, `gho_${v}`, `xoxb-${v}`, `AKIA${'A'.repeat(16)}`, `pk_${v}`])
      expect(redact(`usou ${key}`)).toBe('usou [oculto]')
  })

  test('a short Basic with user and password disappears; the loose word Basic stays', () => {
    expect(redact(`> Authorization: Basic ${btoa('a:b')}`)).toBe('> Authorization: Basic [oculto]')
    expect(redact(`Basic ${btoa('u:abc')}`)).toBe('Basic [oculto]')
    expect(redact('Basic auth ligado')).toBe('Basic auth ligado')
    expect(redact('Authorization: Bearer abc')).toBe('Authorization: Bearer [oculto]')
  })

  test('a password with + in the address and in the form disappears whole', () => {
    expect(redact('https://user:pa+ss@host/x')).toBe('https://[oculto]@host/x')
    expect(redact('password=a+b fim')).toBe('password=[oculto] fim')
    expect(urlWithoutSecret('https://user:pa+ss@host/x?password=a+b')).toBe(
      'https://host/x?password=[oculto]',
    )
  })

  test('urlWithoutSecret runs the parameter name through redaction and never carries the value', () => {
    const t = fake(20)
    const output = urlWithoutSecret(`https://h.com/x?brt_${t}=1&livre=valor-secreto`)
    expect(output).not.toContain(t)
    expect(output).not.toContain('valor-secreto')
    expect(output).toBe('https://h.com/x?[oculto]=[oculto]&livre=[oculto]')
  })

  test('the address scheme only starts at the beginning of a word: long text without :// is fast', () => {
    const start = performance.now()
    redact(`${'a'.repeat(60000)}:x@`)
    redact(`${'a+'.repeat(30000)}:`)
    expect(performance.now() - start).toBeLessThan(50)
    expect(redact('xpostgres://u:s@h')).toBe('xpostgres://[oculto]@h')
  })
})

describe('configuration without secrets', () => {
  test('hides keys by name and only shows whether they are set', () => {
    const v = fake(40)
    const c = configWithoutSecret({
      APP_TOKEN: v,
      BROTO_SECRET: v,
      ANTHROPIC_API_KEY: undefined,
      GOOGLE_CLIENT_SECRET: v,
      METRICAS_TOKEN: v,
      PORT: 3000,
      CANAL: 'beta',
      CADASTRO_ABERTO: undefined,
    })
    expect(JSON.stringify(c)).not.toContain(v)
    expect(c).toEqual({
      APP_TOKEN: '[definido]',
      BROTO_SECRET: '[definido]',
      ANTHROPIC_API_KEY: null,
      GOOGLE_CLIENT_SECRET: '[definido]',
      METRICAS_TOKEN: '[definido]',
      PORT: 3000,
      CANAL: 'beta',
      CADASTRO_ABERTO: null,
    })
  })

  test('takes user, password and token out of addresses', () => {
    const v = `a1${fake(30)}`
    const c = configWithoutSecret({
      SMTP_URL: 'smtps://eu:minhasenha@smtp.exemplo.com:465',
      AUDITORIA_WEBHOOK_URL: `https://hooks.exemplo.com/servicos/${v}?chave=${v}`,
      PUBLIC_URL: 'https://broto.exemplo.com',
    })
    const text = JSON.stringify(c)
    expect(text).not.toContain('minhasenha')
    expect(text).not.toContain(v)
    expect(c.SMTP_URL).toContain('smtp.exemplo.com')
    expect(c.PUBLIC_URL).toBe('https://broto.exemplo.com/')
  })

  test('loose text that looks like a secret goes out too', () => {
    const v = fake(20)
    expect(configWithoutSecret({ OUTRA: `Bearer ${v}` }).OUTRA).not.toContain(v)
  })
})
