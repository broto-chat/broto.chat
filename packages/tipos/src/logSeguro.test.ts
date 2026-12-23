import { describe, expect, test } from 'bun:test'
import { argsSemSegredo, configSemSegredo, descreveErro, redige, urlSemSegredo } from './logSeguro'

const falso = (n: number) => 'x'.repeat(n)

describe('safe log', () => {
  test('hides tokens, passwords and headers', () => {
    const v = falso(20)
    expect(redige(`falhou com Authorization: Bearer ${v}`)).not.toContain(v)
    expect(redige(`token=${v}`)).toBe('token=[oculto]')
    expect(redige(`{"password":"${v}"}`)).not.toContain(v)
    expect(redige(`chave sk-${v}`)).not.toContain(v)
  })

  test('hides user and password in addresses', () => {
    const t = redige('conexão smtp://usuario:minhasenha@smtp.exemplo.com:587 recusada')
    expect(t).not.toContain('minhasenha')
    expect(t).toContain('smtp.exemplo.com')
  })

  test('hides bot token, fine-grained GitHub token and Google key', () => {
    const bot = `123456789:${falso(35)}`
    const t = redige(`POST https://api.telegram.org/bot${bot}/sendMessage falhou`)
    expect(t).not.toContain(bot)
    expect(t).toContain('api.telegram.org')
    const pat = `github_pat_${falso(40)}`
    expect(redige(`git falhou com ${pat}`)).not.toContain(pat)
    const google = `AIza${falso(35)}`
    expect(redige(`?key=${google}&q=1`)).not.toContain(google)
    expect(redige(`chave ${google} recusada`)).not.toContain(google)
  })

  test('keeps plain text', () => {
    expect(redige('canal não encontrado')).toBe('canal não encontrado')
  })

  test('describes errors, texts and objects without secrets', () => {
    const v = falso(12)
    expect(descreveErro(new Error(`APP_TOKEN=${v} inválido`))).not.toContain(v)
    expect(descreveErro(`secret: ${v}`)).toBe('secret: [oculto]')
    expect(descreveErro({ senha: 'a', token: v })).not.toContain(v)
  })
})

describe('connection audit (#678)', () => {
  test('urlWithoutSecret removes user, password and parameter values', () => {
    expect(urlSemSegredo('https://u:s3nh4@host.com/mcp?api_key=abc&x=1#frag')).toBe(
      'https://host.com/mcp?api_key=[oculto]&x=[oculto]',
    )
    expect(urlSemSegredo('https://host.com/mcp')).toBe('https://host.com/mcp')
    expect(urlSemSegredo('não é url token=abc123')).not.toContain('abc123')
  })

  test('argsWithoutSecret hides the value of sensitive options and keys', () => {
    expect(
      argsSemSegredo(['--token', 'a1', '--password=b2', 'API_KEY=c3', '--senha', 'd4', '-v', 'livre']),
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
    expect(argsSemSegredo(['--x', 'brt_abcdef'])).toEqual(['--x', '[oculto]'])
    expect(
      argsSemSegredo([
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
    expect(urlSemSegredo('https://h.com/mcp/a1b2c3d4e5f6g7h8i9j0k1')).toBe('https://h.com/mcp/[oculto]')
    expect(urlSemSegredo('https://h.com/api/v1/servidor-mcp')).toBe('https://h.com/api/v1/servidor-mcp')
  })

  test('argsWithoutSecret runs in linear time with long input', () => {
    const longo = 'key'.repeat(20000)
    const inicio = performance.now()
    const saida = argsSemSegredo([`${longo}!`, `--${longo}!`, `${longo}!=x`, `--${longo}=x`])
    redige(`${'a'.repeat(60000)}!`)
    urlSemSegredo(`https://h.com/${longo}!?${longo}=1`)
    expect(performance.now() - inicio).toBeLessThan(50)
    expect(saida[3]).toBe(`--${longo}=[oculto]`)
  })
})

describe('what redaction covers', () => {
  test('Basic, machine token and provider keys disappear', () => {
    const v = falso(20)
    expect(redige(`cabeçalho Basic ${v}`)).toBe('cabeçalho Basic [oculto]')
    expect(redige(`máquina bm_${v} conectou`)).toBe('máquina [oculto] conectou')
    for (const chave of [`ghp_${v}`, `gho_${v}`, `xoxb-${v}`, `AKIA${'A'.repeat(16)}`, `pk_${v}`])
      expect(redige(`usou ${chave}`)).toBe('usou [oculto]')
  })

  test('a short Basic with user and password disappears; the loose word Basic stays', () => {
    expect(redige(`> Authorization: Basic ${btoa('a:b')}`)).toBe('> Authorization: Basic [oculto]')
    expect(redige(`Basic ${btoa('u:abc')}`)).toBe('Basic [oculto]')
    expect(redige('Basic auth ligado')).toBe('Basic auth ligado')
    expect(redige('Authorization: Bearer abc')).toBe('Authorization: Bearer [oculto]')
  })

  test('a password with + in the address and in the form disappears whole', () => {
    expect(redige('https://user:pa+ss@host/x')).toBe('https://[oculto]@host/x')
    expect(redige('password=a+b fim')).toBe('password=[oculto] fim')
    expect(urlSemSegredo('https://user:pa+ss@host/x?password=a+b')).toBe('https://host/x?password=[oculto]')
  })

  test('urlWithoutSecret runs the parameter name through redaction and never carries the value', () => {
    const t = falso(20)
    const saida = urlSemSegredo(`https://h.com/x?brt_${t}=1&livre=valor-secreto`)
    expect(saida).not.toContain(t)
    expect(saida).not.toContain('valor-secreto')
    expect(saida).toBe('https://h.com/x?[oculto]=[oculto]&livre=[oculto]')
  })

  test('the address scheme only starts at the beginning of a word: long text without :// is fast', () => {
    const inicio = performance.now()
    redige(`${'a'.repeat(60000)}:x@`)
    redige(`${'a+'.repeat(30000)}:`)
    expect(performance.now() - inicio).toBeLessThan(50)
    expect(redige('xpostgres://u:s@h')).toBe('xpostgres://[oculto]@h')
  })
})

describe('configuração sem segredo', () => {
  test('esconde chaves pelo nome e mostra só se estão definidas', () => {
    const v = falso(40)
    const c = configSemSegredo({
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

  test('tira usuário, senha e token dos endereços', () => {
    const v = `a1${falso(30)}`
    const c = configSemSegredo({
      SMTP_URL: 'smtps://eu:minhasenha@smtp.exemplo.com:465',
      AUDITORIA_WEBHOOK_URL: `https://hooks.exemplo.com/servicos/${v}?chave=${v}`,
      PUBLIC_URL: 'https://broto.exemplo.com',
    })
    const texto = JSON.stringify(c)
    expect(texto).not.toContain('minhasenha')
    expect(texto).not.toContain(v)
    expect(c.SMTP_URL).toContain('smtp.exemplo.com')
    expect(c.PUBLIC_URL).toBe('https://broto.exemplo.com/')
  })

  test('texto solto que parece segredo também sai', () => {
    const v = falso(20)
    expect(configSemSegredo({ OUTRA: `Bearer ${v}` }).OUTRA).not.toContain(v)
  })
})
