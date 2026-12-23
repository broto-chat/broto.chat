import { describe, expect, spyOn, test } from 'bun:test'
import { classificaHttp, classificaSaidaDeCli, ErroDeConta, logaBruto, voltaPorExtenso } from './erroDeConta'

const exemploBia = JSON.stringify({
  type: 'result',
  subtype: 'success',
  is_error: true,
  duration_ms: 12,
  duration_api_ms: 0,
  stop_reason: 'stop_sequence',
  session_id: '5b0c-segredo-de-sessao',
  total_cost_usd: 0,
  result: 'Credit balance is too low',
  usage: { input_tokens: 0, output_tokens: 0 },
})

function cli(saida: string, erro = '', codigo = 1) {
  return classificaSaidaDeCli('Claude Code', codigo, saida, erro)
}

function semCru(e: ErroDeConta) {
  for (const t of [e.message, JSON.stringify(e), JSON.stringify({ ...e })])
    expect(t).not.toMatch(/duration_api_ms|session_id|"usage"|total_cost|stop_reason/)
  expect(e.message).not.toContain('{')
}

describe('erro de conta de IA', () => {
  test("Bia's example (credit) becomes a typed error and the message has no JSON", () => {
    const e = cli(exemploBia)
    expect(e).toBeInstanceOf(ErroDeConta)
    expect(e.codigo).toBe('credito_esgotado')
    expect(e.message).toContain('credit')
    semCru(e)
    expect(e.bruto).toContain('duration_api_ms')
  })

  test('the raw output does not appear when serializing', () => {
    expect(Object.keys(cli(exemploBia))).not.toContain('bruto')
  })

  test('disconnected account on Claude Code', () => {
    const e = cli(
      JSON.stringify({ is_error: true, result: 'Invalid API key · Please run /login', usage: {} }),
    )
    expect(e.codigo).toBe('conta_desconectada')
    expect(e.message).toContain('AI accounts')
    semCru(e)
  })

  test('not logged in, via stderr', () => {
    expect(cli('', 'Not logged in · Please run /login').codigo).toBe('conta_desconectada')
  })

  test('login expirado', () => {
    const e = cli(
      JSON.stringify({ is_error: true, result: 'OAuth token has expired', api_error_status: 401 }),
    )
    expect(e.codigo).toBe('login_expirado')
    semCru(e)
  })

  test('limit exhausted, with the time when the provider says', () => {
    const volta = Math.floor(Date.now() / 1000) + 3600
    const e = cli(JSON.stringify({ is_error: true, result: `Claude AI usage limit reached|${volta}` }))
    expect(e.codigo).toBe('limite_esgotado')
    expect(e.voltaEm).toBe(volta * 1000)
    expect(e.message).toMatch(/\d{2}:\d{2}/)
    semCru(e)
  })

  test('limit with no time', () => {
    const e = cli(JSON.stringify({ is_error: true, result: '5-hour limit reached' }))
    expect(e.codigo).toBe('limite_esgotado')
    expect(e.voltaEm).toBeUndefined()
  })

  test('Codex: not logged in and quota exhausted', () => {
    expect(classificaSaidaDeCli('Codex', 1, '', 'Not logged in. Run `codex login`.').codigo).toBe(
      'conta_desconectada',
    )
    expect(classificaSaidaDeCli('Codex', 1, '', 'You exceeded your current quota').codigo).toBe(
      'credito_esgotado',
    )
    expect(classificaSaidaDeCli('Codex', 1, '', 'usage limit reached').codigo).toBe('limite_esgotado')
  })

  test('unknown error: generic message, without dumping the output', () => {
    const e = cli('{"result":"algo estranho","session_id":"abc","usage":{}}', 'traceback longo', 7)
    expect(e.codigo).toBe('falha_do_provedor')
    expect(e.message).not.toMatch(/estranho|traceback|abc|session/)
    expect(e.message.length).toBeLessThan(140)
  })

  test('output that is not even JSON also does not go in the message', () => {
    const e = cli('<html>boom</html>', '')
    expect(e.message).not.toContain('html')
  })

  test('HTTP: a refused key and credit become an account error; 429 and 500 stay temporary', () => {
    expect(classificaHttp('Anthropic', 401, '{"error":{"type":"authentication_error"}}')?.codigo).toBe(
      'conta_desconectada',
    )
    expect(
      classificaHttp('Anthropic', 400, '{"error":{"message":"Your credit balance is too low"}}')?.codigo,
    ).toBe('credito_esgotado')
    expect(classificaHttp('OpenAI', 429, '{"error":{"code":"insufficient_quota"}}')?.codigo).toBe(
      'credito_esgotado',
    )
    expect(classificaHttp('OpenAI', 429, '{"error":{"code":"rate_limit_exceeded"}}')).toBeNull()
    expect(classificaHttp('Anthropic', 529, 'overloaded')).toBeNull()
  })

  test('the raw output only goes to the log passed through the secret filter', () => {
    const chave = `sk-ant-${'x'.repeat(40)}`
    const e = cli(JSON.stringify({ result: `invalid x-api-key ${chave}` }))
    expect(e.bruto).toContain(chave)
    expect(e.message).not.toContain(chave)
    const log = spyOn(console, 'error').mockImplementation(() => {})
    try {
      logaBruto(e)
      const escrito = log.mock.calls.flat().join(' ')
      expect(escrito).toContain('conta_desconectada')
      expect(escrito).not.toContain(chave)
    } finally {
      log.mockRestore()
    }
  })

  test('sem_conta: short message, no raw text', () => {
    const e = new ErroDeConta('sem_conta', 'Anthropic', 'sem ANTHROPIC_API_KEY')
    expect(e.codigo).toBe('sem_conta')
    expect(e.message).toContain('No AI account (Anthropic) connected')
    expect(e.message).not.toContain('ANTHROPIC_API_KEY')
  })
})

describe('Claude Code weekly limit', () => {
  // a saída real do CLI quando a conta bate o limite da semana (cortada no que importa)
  const cru = JSON.stringify({
    is_error: true,
    api_error_status: 429,
    api_error_type: 'rate_limit_error',
    api_error: 'usage_limit_reached',
    result: "You've hit your weekly limit · resets Dec 16 at 7pm (America/Maceio)",
    terminal_reason: 'api_error',
  })

  test('becomes limit exhausted, with the time it comes back', () => {
    const e = classificaSaidaDeCli('Claude Code', 1, cru, '')
    expect(e.codigo).toBe('limite_esgotado')
    expect(e.message).not.toContain('weekly')
  })

  test('the return time in full, in the time zone the CLI says', () => {
    const agora = Date.parse('2026-12-15T21:40:00Z')
    expect(voltaPorExtenso('resets Dec 16 at 7pm (America/Maceio)', agora)).toBe(
      Date.parse('2026-12-16T22:00:00Z'),
    )
    expect(voltaPorExtenso('resets 7:30pm (UTC)', agora)).toBe(Date.parse('2026-12-16T19:30:00Z'))
    expect(voltaPorExtenso('resets Jan 2 at 9am (America/Sao_Paulo)', agora)).toBe(
      Date.parse('2027-01-02T12:00:00Z'),
    )
    expect(voltaPorExtenso('sem hora nenhuma', agora)).toBeUndefined()
  })
})

describe('contexto estourado', () => {
  test('Claude Code thrashing becomes its own code, without the English text', () => {
    const saida = JSON.stringify({
      is_error: true,
      api_error: 'autocompact_thrashing',
      result:
        'Autocompact is thrashing: the context refilled to the limit within 3 turns of the previous compact, 3 times in a row.',
    })
    const e = classificaSaidaDeCli('Claude Code', 1, saida, '')
    expect(e.codigo).toBe('contexto_estourado')
    expect(e.message).toContain('smaller parts')
    expect(e.message).not.toContain('thrashing')
  })
})

describe('pedido grande demais', () => {
  const saida = JSON.stringify({
    duration_api_ms: 0,
    stop_reason: 'stop_sequence',
    usage: { input_tokens: 0, output_tokens: 0, server_tool_use: { web_search_requests: 0 } },
    is_error: true,
    result:
      'Prompt is too long · the request is ~1258408 tokens (limit 1000000) but this conversation is only ~18688 tokens',
  })

  test('becomes its own code, with a message that says what to do', () => {
    const e = classificaSaidaDeCli('Claude Code', 1, saida, '')
    expect(e.codigo).toBe('pedido_grande_demais')
    expect(e.message).toContain('too many tools')
    expect(e.message).not.toContain('1258408')
  })

  test('the reason comes before the JSON, to survive a 500-character cut', () => {
    const e = classificaSaidaDeCli('Claude Code', 1, saida, '')
    expect(e.bruto.slice(0, 500)).toContain('Prompt is too long')
  })

  test('reads the errors list from Claude Code', () => {
    const e = classificaSaidaDeCli(
      'Claude Code',
      1,
      JSON.stringify({ errors: [{ message: 'Invalid API key' }] }),
      '',
    )
    expect(e.codigo).toBe('conta_desconectada')
    expect(e.bruto.slice(0, 200)).toContain('Invalid API key')
  })
})
