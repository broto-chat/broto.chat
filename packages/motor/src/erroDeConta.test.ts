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
    expect(t).not.toMatch(/duration_api_ms|session_id|usage|total_cost|stop_reason/)
  expect(e.message).not.toContain('{')
}

describe('erro de conta de IA', () => {
  test('o exemplo da Bia (crédito) vira erro tipado e a mensagem não tem o JSON', () => {
    const e = cli(exemploBia)
    expect(e).toBeInstanceOf(ErroDeConta)
    expect(e.codigo).toBe('credito_esgotado')
    expect(e.message).toContain('crédito')
    semCru(e)
    expect(e.bruto).toContain('duration_api_ms')
  })

  test('o bruto não aparece ao serializar', () => {
    expect(Object.keys(cli(exemploBia))).not.toContain('bruto')
  })

  test('conta desconectada no Claude Code', () => {
    const e = cli(
      JSON.stringify({ is_error: true, result: 'Invalid API key · Please run /login', usage: {} }),
    )
    expect(e.codigo).toBe('conta_desconectada')
    expect(e.message).toContain('Contas de IA')
    semCru(e)
  })

  test('não logado, por stderr', () => {
    expect(cli('', 'Not logged in · Please run /login').codigo).toBe('conta_desconectada')
  })

  test('login expirado', () => {
    const e = cli(
      JSON.stringify({ is_error: true, result: 'OAuth token has expired', api_error_status: 401 }),
    )
    expect(e.codigo).toBe('login_expirado')
    semCru(e)
  })

  test('limite esgotado, com a hora quando o provedor diz', () => {
    const volta = Math.floor(Date.now() / 1000) + 3600
    const e = cli(JSON.stringify({ is_error: true, result: `Claude AI usage limit reached|${volta}` }))
    expect(e.codigo).toBe('limite_esgotado')
    expect(e.voltaEm).toBe(volta * 1000)
    expect(e.message).toMatch(/\d{2}:\d{2}/)
    semCru(e)
  })

  test('limite sem hora', () => {
    const e = cli(JSON.stringify({ is_error: true, result: '5-hour limit reached' }))
    expect(e.codigo).toBe('limite_esgotado')
    expect(e.voltaEm).toBeUndefined()
  })

  test('Codex: não logado e cota esgotada', () => {
    expect(classificaSaidaDeCli('Codex', 1, '', 'Not logged in. Run `codex login`.').codigo).toBe(
      'conta_desconectada',
    )
    expect(classificaSaidaDeCli('Codex', 1, '', 'You exceeded your current quota').codigo).toBe(
      'credito_esgotado',
    )
    expect(classificaSaidaDeCli('Codex', 1, '', 'usage limit reached').codigo).toBe('limite_esgotado')
  })

  test('erro desconhecido: mensagem genérica, sem despejar a saída', () => {
    const e = cli('{"result":"algo estranho","session_id":"abc","usage":{}}', 'traceback longo', 7)
    expect(e.codigo).toBe('falha_do_provedor')
    expect(e.message).not.toMatch(/estranho|traceback|abc|session/)
    expect(e.message.length).toBeLessThan(140)
  })

  test('saída que nem é JSON também não vai na mensagem', () => {
    const e = cli('<html>boom</html>', '')
    expect(e.message).not.toContain('html')
  })

  test('HTTP: chave recusada e crédito viram erro de conta; 429 e 500 seguem temporários', () => {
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

  test('o bruto só vai ao log passado pelo filtro de segredos', () => {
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

  test('sem_conta: mensagem curta, sem texto cru', () => {
    const e = new ErroDeConta('sem_conta', 'Anthropic', 'sem ANTHROPIC_API_KEY')
    expect(e.codigo).toBe('sem_conta')
    expect(e.message).toContain('Nenhuma conta de IA (Anthropic) conectada')
    expect(e.message).not.toContain('ANTHROPIC_API_KEY')
  })
})

describe('limite semanal do Claude Code', () => {
  // a saída real do CLI quando a conta bate o limite da semana (cortada no que importa)
  const cru = JSON.stringify({
    is_error: true,
    api_error_status: 429,
    api_error_type: 'rate_limit_error',
    api_error: 'usage_limit_reached',
    result: "You've hit your weekly limit · resets Dec 16 at 7pm (America/Maceio)",
    terminal_reason: 'api_error',
  })

  test('vira limite esgotado, com a hora em que volta', () => {
    const e = classificaSaidaDeCli('Claude Code', 1, cru, '')
    expect(e.codigo).toBe('limite_esgotado')
    expect(e.message).not.toContain('weekly')
  })

  test('a hora de volta por extenso, no fuso que o CLI diz', () => {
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
  test('o thrashing do Claude Code vira código próprio, sem o texto em inglês', () => {
    const saida = JSON.stringify({
      is_error: true,
      api_error: 'autocompact_thrashing',
      result:
        'Autocompact is thrashing: the context refilled to the limit within 3 turns of the previous compact, 3 times in a row.',
    })
    const e = classificaSaidaDeCli('Claude Code', 1, saida, '')
    expect(e.codigo).toBe('contexto_estourado')
    expect(e.message).toContain('partes menores')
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

  test('vira um código próprio, com mensagem que diz o que fazer', () => {
    const e = classificaSaidaDeCli('Claude Code', 1, saida, '')
    expect(e.codigo).toBe('pedido_grande_demais')
    expect(e.message).toContain('ferramentas demais')
    expect(e.message).not.toContain('1258408')
  })

  test('o motivo vem antes do JSON, para sobreviver a um corte de 500 caracteres', () => {
    const e = classificaSaidaDeCli('Claude Code', 1, saida, '')
    expect(e.bruto.slice(0, 500)).toContain('Prompt is too long')
  })

  test('lê a lista errors do Claude Code', () => {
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
