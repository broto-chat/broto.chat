import { describe, expect, test } from 'bun:test'
import { AccountError, classifyCliOutput, classifyHttp, logRaw, rollbackByLong } from './accountError'

const biaExample = JSON.stringify({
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

function cli(output: string, error = '', code = 1) {
  return classifyCliOutput('Claude Code', code, output, error)
}

function withoutRaw(e: AccountError) {
  for (const t of [e.message, JSON.stringify(e), JSON.stringify({ ...e })])
    expect(t).not.toMatch(/duration_api_ms|session_id|"usage"|total_cost|stop_reason/)
  expect(e.message).not.toContain('{')
}

describe('erro de conta de IA', () => {
  test("Bia's example (credit) becomes a typed error and the message has no JSON", () => {
    const e = cli(biaExample)
    expect(e).toBeInstanceOf(AccountError)
    expect(e.codigo).toBe('credito_esgotado')
    expect(e.message).toContain('credit')
    withoutRaw(e)
    expect(e.bruto).toContain('duration_api_ms')
  })

  test('the raw output does not appear when serializing', () => {
    expect(Object.keys(cli(biaExample))).not.toContain('bruto')
  })

  test('disconnected account on Claude Code', () => {
    const e = cli(
      JSON.stringify({ is_error: true, result: 'Invalid API key · Please run /login', usage: {} }),
    )
    expect(e.codigo).toBe('conta_desconectada')
    expect(e.message).toContain('AI and usage')
    withoutRaw(e)
  })

  test('not logged in, via stderr', () => {
    expect(cli('', 'Not logged in · Please run /login').codigo).toBe('conta_desconectada')
  })

  test('login expirado', () => {
    const e = cli(
      JSON.stringify({ is_error: true, result: 'OAuth token has expired', api_error_status: 401 }),
    )
    expect(e.codigo).toBe('login_expirado')
    withoutRaw(e)
  })

  test('limit exhausted, with the time when the provider says', () => {
    const rollback = Math.floor(Date.now() / 1000) + 3600
    const e = cli(JSON.stringify({ is_error: true, result: `Claude AI usage limit reached|${rollback}` }))
    expect(e.codigo).toBe('limite_esgotado')
    expect(e.voltaEm).toBe(rollback * 1000)
    expect(e.message).toMatch(/\d{2}:\d{2}/)
    withoutRaw(e)
  })

  test('limit with no time', () => {
    const e = cli(JSON.stringify({ is_error: true, result: '5-hour limit reached' }))
    expect(e.codigo).toBe('limite_esgotado')
    expect(e.voltaEm).toBeUndefined()
  })

  test('Codex: not logged in and quota exhausted', () => {
    expect(classifyCliOutput('Codex', 1, '', 'Not logged in. Run `codex login`.').codigo).toBe(
      'conta_desconectada',
    )
    expect(classifyCliOutput('Codex', 1, '', 'You exceeded your current quota').codigo).toBe(
      'credito_esgotado',
    )
    expect(classifyCliOutput('Codex', 1, '', 'usage limit reached').codigo).toBe('limite_esgotado')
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
    expect(classifyHttp('Anthropic', 401, '{"error":{"type":"authentication_error"}}')?.codigo).toBe(
      'conta_desconectada',
    )
    expect(
      classifyHttp('Anthropic', 400, '{"error":{"message":"Your credit balance is too low"}}')?.codigo,
    ).toBe('credito_esgotado')
    expect(classifyHttp('OpenAI', 429, '{"error":{"code":"insufficient_quota"}}')?.codigo).toBe(
      'credito_esgotado',
    )
    expect(classifyHttp('OpenAI', 429, '{"error":{"code":"rate_limit_exceeded"}}')).toBeNull()
    expect(classifyHttp('Anthropic', 529, 'overloaded')).toBeNull()
  })

  test('the raw output only goes to the log passed through the secret filter', () => {
    const key = `sk-ant-${'x'.repeat(40)}`
    const e = cli(JSON.stringify({ result: `invalid x-api-key ${key}` }))
    expect(e.bruto).toContain(key)
    expect(e.message).not.toContain(key)
    const lines: unknown[] = []
    logRaw({ error: (msg, fields) => lines.push(msg, fields) }, e, { execucao: 'x1' })
    const written = JSON.stringify(lines)
    expect(written).toContain('conta_desconectada')
    expect(written).toContain('x1')
    expect(written).not.toContain(key)
  })

  test('sem_conta: short message, no raw text', () => {
    const e = new AccountError('sem_conta', 'Anthropic', 'sem ANTHROPIC_API_KEY')
    expect(e.codigo).toBe('sem_conta')
    expect(e.message).toContain('No AI account (Anthropic) connected')
    expect(e.message).not.toContain('ANTHROPIC_API_KEY')
  })
})

describe('Claude Code weekly limit', () => {
  // a saída real do CLI quando a conta bate o limite da semana (cortada no que importa)
  const rawText = JSON.stringify({
    is_error: true,
    api_error_status: 429,
    api_error_type: 'rate_limit_error',
    api_error: 'usage_limit_reached',
    result: "You've hit your weekly limit · resets Dec 16 at 7pm (America/Maceio)",
    terminal_reason: 'api_error',
  })

  test('becomes limit exhausted, with the time it comes back', () => {
    const e = classifyCliOutput('Claude Code', 1, rawText, '')
    expect(e.codigo).toBe('limite_esgotado')
    expect(e.message).not.toContain('weekly')
  })

  test('the return time in full, in the time zone the CLI says', () => {
    const now = Date.parse('2026-12-15T21:40:00Z')
    expect(rollbackByLong('resets Dec 16 at 7pm (America/Maceio)', now)).toBe(
      Date.parse('2026-12-16T22:00:00Z'),
    )
    expect(rollbackByLong('resets 7:30pm (UTC)', now)).toBe(Date.parse('2026-12-16T19:30:00Z'))
    expect(rollbackByLong('resets Jan 2 at 9am (America/Sao_Paulo)', now)).toBe(
      Date.parse('2027-01-02T12:00:00Z'),
    )
    expect(rollbackByLong('sem hora nenhuma', now)).toBeUndefined()
  })
})

describe('contexto estourado', () => {
  test('Claude Code thrashing becomes its own code, without the English text', () => {
    const output = JSON.stringify({
      is_error: true,
      api_error: 'autocompact_thrashing',
      result:
        'Autocompact is thrashing: the context refilled to the limit within 3 turns of the previous compact, 3 times in a row.',
    })
    const e = classifyCliOutput('Claude Code', 1, output, '')
    expect(e.codigo).toBe('contexto_estourado')
    expect(e.message).toContain('smaller parts')
    expect(e.message).not.toContain('thrashing')
  })
})

describe('pedido grande demais', () => {
  const output = JSON.stringify({
    duration_api_ms: 0,
    stop_reason: 'stop_sequence',
    usage: { input_tokens: 0, output_tokens: 0, server_tool_use: { web_search_requests: 0 } },
    is_error: true,
    result:
      'Prompt is too long · the request is ~1258408 tokens (limit 1000000) but this conversation is only ~18688 tokens',
  })

  test('becomes its own code, with a message that says what to do', () => {
    const e = classifyCliOutput('Claude Code', 1, output, '')
    expect(e.codigo).toBe('pedido_grande_demais')
    expect(e.message).toContain('too many tools')
    expect(e.message).not.toContain('1258408')
  })

  test('the reason comes before the JSON, to survive a 500-character cut', () => {
    const e = classifyCliOutput('Claude Code', 1, output, '')
    expect(e.bruto.slice(0, 500)).toContain('Prompt is too long')
  })

  test('reads the errors list from Claude Code', () => {
    const e = classifyCliOutput(
      'Claude Code',
      1,
      JSON.stringify({ errors: [{ message: 'Invalid API key' }] }),
      '',
    )
    expect(e.codigo).toBe('conta_desconectada')
    expect(e.bruto.slice(0, 200)).toContain('Invalid API key')
  })
})

describe('vault value at the cut', () => {
  const secret = 'S3nh4-do-homolog-bem-comprida'
  const mask = (text: string) => text.replaceAll(secret, '••••')
  const straddling = (limit: number) => `${'x'.repeat(limit - 8)}${secret} fim`

  test('an HTTP refusal is masked before it is cut', () => {
    const e = classifyHttp('Acme', 401, straddling(2000))
    expect(e?.masked(mask).bruto).not.toContain(secret.slice(0, 6))
  })

  test('the CLI output is masked before it is cut, in every part', () => {
    for (const [output, error] of [
      [straddling(2000), ''],
      ['', straddling(2000)],
      [JSON.stringify({ result: straddling(1000) }), ''],
    ] as const) {
      const e = classifyCliOutput('Claude Code', 1, output, error)
      expect(e.masked(mask).bruto).not.toContain(secret.slice(0, 6))
      expect(e.returningAt(1).masked(mask).bruto).not.toContain(secret.slice(0, 6))
    }
  })
})
