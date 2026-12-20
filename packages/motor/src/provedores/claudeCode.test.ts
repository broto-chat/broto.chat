import { afterAll, describe, expect, test } from 'bun:test'
import { chmodSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { claudeCode } from './claudeCode'

const dir = pastaTemporaria('broto-cc-')
afterAll(() => rmSync(dir, { recursive: true, force: true }))

/** Um "claude" de mentira: grava os argumentos e o ambiente que recebeu e responde em JSON. */
function falso(uso = '{"input_tokens":3,"output_tokens":4}') {
  const saida = join(dir, 'args.json')
  const bin = join(dir, 'claude')
  writeFileSync(
    bin,
    `#!/bin/sh\nprintf '%s\\n' "$@" > "${saida}"\nprintf '%s' "$MCP_TOOL_TIMEOUT" > "${saida}.env"\nprintf '%s' "$CLAUDE_CODE_AUTO_COMPACT_WINDOW" > "${saida}.teto"\necho '{"result":" oi ","usage":${uso}}'\n`,
  )
  chmodSync(bin, 0o755)
  return {
    bin,
    args: () => readFileSync(saida, 'utf8').split('\n'),
    env: () => readFileSync(`${saida}.env`, 'utf8'),
    teto: () => readFileSync(`${saida}.teto`, 'utf8'),
  }
}

const base = {
  sistema: 'sistema',
  turnos: [{ papel: 'usuario' as const, texto: 'olá' }],
  ferramentas: [],
  modelo: 'padrão',
  esforco: 'medio' as const,
  pasta: dir,
}

describe('provedor Claude Code', () => {
  test('com ponte: só as ferramentas do broto são liberadas, sem pular permissões', async () => {
    const f = falso()
    const r = await claudeCode(f.bin).responde({
      ...base,
      ponte: { url: 'http://x/api/mcp/ponte', token: 'brt_abc', semNativas: ['Bash', 'BashOutput'] },
    })
    expect(r.texto).toBe('oi')
    expect(r.uso).toEqual({ entrada: 3, saida: 4 })
    const a = f.args()
    expect(a[a.indexOf('--allowedTools') + 1]).toBe('mcp__broto')
    // o terminal próprio fica desligado: os comandos vão pelo broto (ADR 0085)
    expect(a[a.indexOf('--disallowedTools') + 1]).toBe('Bash,BashOutput')
    expect(a).toContain('--strict-mcp-config')
    expect(a).not.toContain('--dangerously-skip-permissions')
    expect(a[a.indexOf('--permission-mode') + 1]).toBe('acceptEdits')
    expect(a).not.toContain('--model')
    const mcp = JSON.parse(a[a.indexOf('--mcp-config') + 1] ?? '')
    expect(mcp.mcpServers.broto.headers.Authorization).toBe('Bearer brt_abc')
    expect(f.env()).toBe(String(30 * 60_000 + 30_000))
  })

  test('os conectores, plugins e habilidades da conta ficam de fora, com ou sem ponte', async () => {
    const f = falso()
    await claudeCode(f.bin).responde(base)
    expect(f.args()).toContain('--strict-mcp-config')
    expect(f.args()).toContain('--disable-slash-commands')
    await claudeCode(f.bin).responde({ ...base, ponte: { url: 'http://x/api/mcp/ponte', token: 'brt_abc' } })
    expect(f.args()).toContain('--strict-mcp-config')
    expect(f.args()).toContain('--disable-slash-commands')
  })

  test('teto de contexto de 200K e o cache entra na conta da entrada', async () => {
    const f = falso(
      '{"input_tokens":10,"output_tokens":5,"cache_creation_input_tokens":1000,"cache_read_input_tokens":90000}',
    )
    const r = await claudeCode(f.bin).responde(base)
    expect(f.teto()).toBe('200000')
    // 10 + 1000 × 1,25 + 90000 × 0,1
    expect(r.uso).toEqual({ entrada: 10_260, saida: 5 })
    process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW = '400k'
    try {
      await claudeCode(f.bin).responde(base)
      expect(f.teto()).toBe('400k')
    } finally {
      delete process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW
    }
  })

  test('sem ponte não passa MCP nem libera ferramenta nenhuma; modelo explícito vai junto', async () => {
    const f = falso()
    await claudeCode(f.bin).responde({ ...base, modelo: 'sonnet' })
    const a = f.args()
    expect(a).not.toContain('--mcp-config')
    expect(a).not.toContain('--allowedTools')
    expect(a).not.toContain('--disallowedTools')
    expect(a).toContain('--strict-mcp-config')
    expect(a[a.indexOf('--model') + 1]).toBe('sonnet')
  })

  test('saída que não é JSON vira o texto; código de saída diferente de zero vira erro', async () => {
    const bin = join(dir, 'ruim')
    writeFileSync(bin, '#!/bin/sh\necho "texto solto"\n')
    chmodSync(bin, 0o755)
    expect((await claudeCode(bin).responde(base)).texto).toBe('texto solto')
    const quebra = join(dir, 'quebra')
    writeFileSync(quebra, '#!/bin/sh\necho "falhou" >&2\nexit 3\n')
    chmodSync(quebra, 0o755)
    await expect(claudeCode(quebra).responde(base)).rejects.toThrow('não conseguiu terminar')
  })

  test('com a pasta da conta, o login de fora não passa e vale só a pasta', async () => {
    const bin = join(dir, 'ambiente')
    const saida = join(dir, 'ambiente.txt')
    writeFileSync(
      bin,
      `#!/bin/sh\nprintf '%s|%s|%s|%s|%s' "$ANTHROPIC_API_KEY" "$ANTHROPIC_AUTH_TOKEN" "$CLAUDE_CODE_OAUTH_TOKEN" "$CLAUDE_CONFIG_DIR" "$ENABLE_TOOL_SEARCH" > "${saida}"\necho '{"result":"ok"}'\n`,
    )
    chmodSync(bin, 0o755)
    const antes = { ...process.env }
    process.env.ANTHROPIC_API_KEY = 'chave-de-fora'
    process.env.ANTHROPIC_AUTH_TOKEN = 'token-de-fora'
    process.env.CLAUDE_CODE_OAUTH_TOKEN = 'oauth-de-fora'
    process.env.CLAUDE_CONFIG_DIR = '/outra/pasta'
    try {
      await claudeCode(bin, { pasta: '/dados/contas-ia/x' }).responde(base)
      expect(readFileSync(saida, 'utf8')).toBe('|||/dados/contas-ia/x|false')
      await claudeCode(bin).responde(base)
      expect(readFileSync(saida, 'utf8')).toBe('chave-de-fora|token-de-fora|oauth-de-fora|/outra/pasta|false')
    } finally {
      for (const k of [
        'ANTHROPIC_API_KEY',
        'ANTHROPIC_AUTH_TOKEN',
        'CLAUDE_CODE_OAUTH_TOKEN',
        'CLAUDE_CONFIG_DIR',
      ])
        if (antes[k] === undefined) delete process.env[k]
        else process.env[k] = antes[k]
    }
  })
})

describe('Claude Code com erro de conta', () => {
  test('crédito acabado: erro tipado, sem o JSON do CLI na mensagem', async () => {
    const bin = join(dir, 'semcredito')
    writeFileSync(
      bin,
      `#!/bin/sh\necho '{"duration_api_ms":0,"stop_reason":"stop_sequence","session_id":"x","is_error":true,"result":"Credit balance is too low","usage":{}}'\nexit 1\n`,
    )
    chmodSync(bin, 0o755)
    const erro = await claudeCode(bin)
      .responde(base)
      .catch((e) => e)
    expect(erro.codigo).toBe('credito_esgotado')
    expect(erro.message).not.toMatch(/duration_api_ms|session_id|usage/)
  })
})
