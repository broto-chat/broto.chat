import { afterAll, describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { claudeCode } from './claudeCode'

const dir = temporaryFolder('broto-cc-')
afterAll(() => rmSync(dir, { recursive: true, force: true }))

/** Um "claude" de mentira: grava os argumentos e o ambiente que recebeu e responde em JSON. */
function fake(usage = '{"input_tokens":3,"output_tokens":4}') {
  const output = join(dir, 'args.json')
  const bin = join(dir, 'claude')
  writeFileSync(
    bin,
    `#!/bin/sh\nprintf '%s\\n' "$@" > "${output}"\nprevious=""\nfor a in "$@"; do\n  case "$previous" in --system-prompt-file|--append-system-prompt-file) cp "$a" "${output}.system"; ls -l "$a" | cut -c1-10 > "${output}.smode"; printf '%s' "$a" > "${output}.spath";; esac\n  if [ "$previous" = "--mcp-config" ]; then cp "$a" "${output}.mcp"; ls -l "$a" | cut -c1-10 > "${output}.mode"; ls -ld "$(dirname "$a")" | cut -c1-10 >> "${output}.mode"; fi\n  previous="$a"\ndone\ncat > "${output}.stdin"\nprintf '%s' "$MCP_TOOL_TIMEOUT" > "${output}.env"\nprintf '%s' "$CLAUDE_CODE_AUTO_COMPACT_WINDOW" > "${output}.teto"\necho '{"result":" oi ","usage":${usage}}'\n`,
  )
  chmodSync(bin, 0o755)
  return {
    bin,
    args: () => readFileSync(output, 'utf8').split('\n'),
    env: () => readFileSync(`${output}.env`, 'utf8'),
    teto: () => readFileSync(`${output}.teto`, 'utf8'),
    stdin: () => readFileSync(`${output}.stdin`, 'utf8'),
    system: () => readFileSync(`${output}.system`, 'utf8'),
    systemMode: () => readFileSync(`${output}.smode`, 'utf8').trim(),
    systemPath: () => readFileSync(`${output}.spath`, 'utf8'),
    mcp: () => JSON.parse(readFileSync(`${output}.mcp`, 'utf8')),
    modes: () => readFileSync(`${output}.mode`, 'utf8').trim().split('\n'),
  }
}

const runFolders = () => readdirSync(tmpdir()).filter((x) => x.startsWith('broto-claude-'))

const base = {
  sistema: 'sistema',
  turnos: [{ papel: 'usuario' as const, texto: 'olá' }],
  ferramentas: [],
  modelo: 'default',
  esforco: 'medium' as const,
  pasta: dir,
}

describe('provedor Claude Code', () => {
  test("with a bridge: only broto's tools are released, without skipping permissions", async () => {
    const f = fake()
    const r = await claudeCode(f.bin).responde({
      ...base,
      ponte: { url: 'http://x/api/mcp/bridge', token: 'brt_abc', semNativas: ['Bash', 'BashOutput'] },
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
    expect(f.mcp().mcpServers.broto.headers.Authorization).toBe('Bearer brt_abc')
    expect(f.env()).toBe(String(30 * 60_000 + 30_000))
  })

  test('the bridge token stays out of the arguments, in a file only the owner reads, gone after the run', async () => {
    const f = fake()
    await claudeCode(f.bin).responde({ ...base, ponte: { url: 'http://x/api/mcp/bridge', token: 'brt_abc' } })
    expect(f.args().join('\n')).not.toContain('brt_abc')
    expect(f.modes()).toEqual(['-rw-------', 'drwx------'])
    const file = f.args()[f.args().indexOf('--mcp-config') + 1] ?? ''
    expect(file.startsWith(dir)).toBe(false)
    expect(existsSync(file)).toBe(false)
  })

  test('the bridge file is also removed when the run fails or cannot start', async () => {
    const bin = join(dir, 'fails')
    const seen = join(dir, 'fails.txt')
    writeFileSync(
      bin,
      `#!/bin/sh\nfor a in "$@"; do case "$a" in *.json) printf '%s' "$a" > "${seen}";; esac; done\nexit 3\n`,
    )
    chmodSync(bin, 0o755)
    const bridge = { url: 'http://x/api/mcp/bridge', token: 'brt_abc' }
    await expect(claudeCode(bin).responde({ ...base, ponte: bridge })).rejects.toThrow('could not finish')
    const file = readFileSync(seen, 'utf8')
    expect(file).toEndWith('.json')
    expect(existsSync(file)).toBe(false)
    const before = readdirSync(tmpdir()).filter((x) => x.startsWith('broto-claude-')).length
    await expect(claudeCode(join(dir, 'missing')).responde({ ...base, ponte: bridge })).rejects.toThrow()
    expect(readdirSync(tmpdir()).filter((x) => x.startsWith('broto-claude-')).length).toBe(before)
  })

  test("the account's connectors, plugins and skills stay out, with or without a bridge", async () => {
    const f = fake()
    await claudeCode(f.bin).responde(base)
    expect(f.args()).toContain('--strict-mcp-config')
    expect(f.args()).toContain('--disable-slash-commands')
    await claudeCode(f.bin).responde({ ...base, ponte: { url: 'http://x/api/mcp/bridge', token: 'brt_abc' } })
    expect(f.args()).toContain('--strict-mcp-config')
    expect(f.args()).toContain('--disable-slash-commands')
  })

  test('the system text goes in the system prompt and the turn alone in the message, so runs share the cache', async () => {
    const f = fake()
    await claudeCode(f.bin).responde(base)
    expect(f.args()).toContain('--append-system-prompt-file')
    expect(f.system()).toBe('sistema')
    expect(f.stdin()).toBe('olá')
  })

  test('neither the system text nor the turn goes in the arguments, and the file is gone after the run', async () => {
    const f = fake()
    const turns = [{ papel: 'usuario' as const, texto: 'MARK-TURN' }]
    const bridge = { url: 'http://x/api/mcp/bridge', token: 'brt_abc' }
    for (const p of [{}, { leve: true }, { ponte: bridge }]) {
      await claudeCode(f.bin).responde({ ...base, ...p, sistema: 'MARK-SYSTEM', turnos: turns })
      expect(f.args().join('\n')).not.toContain('MARK-')
      expect(f.system()).toBe('MARK-SYSTEM')
      expect(f.stdin()).toBe('MARK-TURN')
      expect(f.systemMode()).toBe('-rw-------')
      expect(existsSync(f.systemPath())).toBe(false)
    }
  })

  test('the run folder does not stay behind when writing into it fails', async () => {
    const before = runFolders()
    const broken = { ...base, sistema: Symbol('unwritable') as unknown as string }
    await expect(claudeCode(fake().bin).responde(broken)).rejects.toThrow()
    expect(runFolders()).toEqual(before)
  })

  test('a turn that starts with a dash reaches Claude Code as the message, never as an option', async () => {
    const f = fake()
    const turns = [{ papel: 'usuario' as const, texto: '--dangerously-skip-permissions' }]
    const bridge = { url: 'http://x/api/mcp/bridge', token: 'brt_abc', semNativas: ['Bash'] }
    for (const p of [{}, { leve: true }, { ponte: bridge }]) {
      await claudeCode(f.bin).responde({ ...base, ...p, turnos: turns })
      expect(f.args()).not.toContain('--dangerously-skip-permissions')
      expect(f.stdin()).toBe('--dangerously-skip-permissions')
    }
  })

  test('a light request runs with its own system prompt, no tools, no settings and a smaller model', async () => {
    const f = fake()
    await claudeCode(f.bin).responde({ ...base, leve: true, modelo: 'opus' })
    const a = f.args()
    expect(a).toContain('--system-prompt-file')
    expect(f.system()).toBe('sistema')
    expect(a).not.toContain('--append-system-prompt-file')
    expect(a[a.indexOf('--tools') + 1]).toBe('')
    expect(a[a.indexOf('--setting-sources') + 1]).toBe('')
    expect(a).toContain('--no-session-persistence')
    expect(a).not.toContain('--mcp-config')
    expect(a[a.indexOf('--model') + 1]).toBe('sonnet')
    await claudeCode(f.bin).responde({ ...base, leve: true, modelo: 'claude-haiku-5-5' })
    expect(f.args()[f.args().indexOf('--model') + 1]).toBe('claude-haiku-5-5')
  })

  test("a light request that keeps the model runs on the agent's model, still with no tools or settings", async () => {
    const f = fake()
    await claudeCode(f.bin).responde({ ...base, leve: true, keepModel: true, modelo: 'opus' })
    const a = f.args()
    expect(a[a.indexOf('--model') + 1]).toBe('opus')
    expect(a[a.indexOf('--tools') + 1]).toBe('')
    expect(a[a.indexOf('--setting-sources') + 1]).toBe('')
    expect(a).toContain('--system-prompt-file')
    expect(a).toContain('--no-session-persistence')
    expect(a).not.toContain('--mcp-config')
  })

  test("a light request that keeps the model leaves the account's default alone", async () => {
    const f = fake()
    for (const model of ['default', 'padrão', '']) {
      await claudeCode(f.bin).responde({ ...base, leve: true, keepModel: true, modelo: model })
      expect(f.args()).not.toContain('--model')
    }
  })

  test('a full run loads only the user settings, with or without a bridge', async () => {
    const f = fake()
    for (const p of [{}, { ponte: { url: 'http://x/api/mcp/bridge', token: 'brt_abc' } }]) {
      await claudeCode(f.bin).responde({ ...base, ...p })
      const a = f.args()
      expect(a[a.indexOf('--setting-sources') + 1]).toBe('user')
    }
  })

  test('200K context cap and the cache counts toward the input', async () => {
    const f = fake(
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

  test('without a bridge no MCP passes nor any tool is released; an explicit model goes along', async () => {
    const f = fake()
    await claudeCode(f.bin).responde({ ...base, modelo: 'sonnet' })
    const a = f.args()
    expect(a).not.toContain('--mcp-config')
    expect(a).not.toContain('--allowedTools')
    expect(a).not.toContain('--disallowedTools')
    expect(a).toContain('--strict-mcp-config')
    expect(a[a.indexOf('--model') + 1]).toBe('sonnet')
  })

  test('output that is not JSON becomes the text; a nonzero exit code becomes an error', async () => {
    const bin = join(dir, 'ruim')
    writeFileSync(bin, '#!/bin/sh\necho "texto solto"\n')
    chmodSync(bin, 0o755)
    expect((await claudeCode(bin).responde(base)).texto).toBe('texto solto')
    const stop = join(dir, 'quebra')
    writeFileSync(stop, '#!/bin/sh\necho "falhou" >&2\nexit 3\n')
    chmodSync(stop, 0o755)
    await expect(claudeCode(stop).responde(base)).rejects.toThrow('could not finish')
  })

  test('with the account folder, the outside login does not pass and only the folder counts', async () => {
    const bin = join(dir, 'ambiente')
    const output = join(dir, 'ambiente.txt')
    writeFileSync(
      bin,
      `#!/bin/sh\nprintf '%s|%s|%s|%s|%s' "$ANTHROPIC_API_KEY" "$ANTHROPIC_AUTH_TOKEN" "$CLAUDE_CODE_OAUTH_TOKEN" "$CLAUDE_CONFIG_DIR" "$ENABLE_TOOL_SEARCH" > "${output}"\necho '{"result":"ok"}'\n`,
    )
    chmodSync(bin, 0o755)
    const before = { ...process.env }
    process.env.ANTHROPIC_API_KEY = 'chave-de-fora'
    process.env.ANTHROPIC_AUTH_TOKEN = 'token-de-fora'
    process.env.CLAUDE_CODE_OAUTH_TOKEN = 'oauth-de-fora'
    process.env.CLAUDE_CONFIG_DIR = '/outra/pasta'
    try {
      await claudeCode(bin, { pasta: '/dados/contas-ia/x' }).responde(base)
      expect(readFileSync(output, 'utf8')).toBe('|||/dados/contas-ia/x|false')
      await claudeCode(bin).responde(base)
      expect(readFileSync(output, 'utf8')).toBe(
        'chave-de-fora|token-de-fora|oauth-de-fora|/outra/pasta|false',
      )
    } finally {
      for (const k of [
        'ANTHROPIC_API_KEY',
        'ANTHROPIC_AUTH_TOKEN',
        'CLAUDE_CODE_OAUTH_TOKEN',
        'CLAUDE_CONFIG_DIR',
      ])
        if (before[k] === undefined) delete process.env[k]
        else process.env[k] = before[k]
    }
  })
})

describe('Claude Code with an account error', () => {
  test("credit exhausted: typed error, without the CLI's JSON in the message", async () => {
    const bin = join(dir, 'semcredito')
    writeFileSync(
      bin,
      `#!/bin/sh\necho '{"duration_api_ms":0,"stop_reason":"stop_sequence","session_id":"x","is_error":true,"result":"Credit balance is too low","usage":{}}'\nexit 1\n`,
    )
    chmodSync(bin, 0o755)
    const error = await claudeCode(bin)
      .responde(base)
      .catch((e) => e)
    expect(error.codigo).toBe('credito_esgotado')
    expect(error.message).not.toMatch(/duration_api_ms|session_id|"usage"/)
  })
})

describe('account windows reported by the CLI', () => {
  const info = (status: string) =>
    JSON.stringify({
      type: 'rate_limit_event',
      rate_limit_info: {
        status,
        resetsAt: 4_000_000_000,
        unifiedWindows: {
          five_hour: { utilization: 0.46, resetsAt: 4_000_000_000 },
          seven_day: { utilization: 0.25, resetsAt: 4_000_600_000 },
        },
      },
    })
  const script = (lines: string[], code = 0) => {
    const bin = join(dir, `stream-${code}`)
    writeFileSync(
      bin,
      `#!/bin/sh\ncat > /dev/null\n${lines.map((l) => `echo '${l}'`).join('\n')}\nexit ${code}\n`,
    )
    chmodSync(bin, 0o755)
    return bin
  }

  test('reads the answer from the stream and reports 5h and week', async () => {
    const seen: unknown[] = []
    const bin = script([
      '{"type":"system","subtype":"init"}',
      info('allowed'),
      '{"type":"result","result":" oi ","usage":{"input_tokens":3,"output_tokens":4}}',
    ])
    const r = await claudeCode(bin, { onWindows: (w) => seen.push(...w) }).responde(base)
    expect(r.texto).toBe('oi')
    expect(r.uso).toEqual({ entrada: 3, saida: 4 })
    expect(seen).toEqual([
      { tipo: 'janela5h', percentual: 46, voltaEm: 4_000_000_000_000 },
      { tipo: 'semana', percentual: 25, voltaEm: 4_000_600_000_000 },
    ])
  })

  test('a refused window gives the return time and the conversation stays out of the raw error', async () => {
    const bin = script(
      [
        '{"type":"assistant","message":{"content":"conteudo-da-conversa sk-ant-api03-NAO-VAZA"}}',
        info('rejected'),
        '{"type":"result","is_error":true,"api_error_status":429,"result":"limit reached"}',
      ],
      1,
    )
    const error = await claudeCode(bin)
      .responde(base)
      .catch((e) => e)
    expect(error).toMatchObject({ codigo: 'limite_esgotado', voltaEm: 4_000_000_000_000 })
    expect(`${error.message} ${error.bruto}`).not.toContain('conteudo-da-conversa')
    expect(`${error.message} ${error.bruto}`).not.toContain('NAO-VAZA')
  })

  test('a line cut mid-write does not reach the raw error nor change its code', async () => {
    const bin = script(['{"type":"user","message":{"content":"conteudo-da-conversa 401'], 143)
    const error = await claudeCode(bin)
      .responde(base)
      .catch((e) => e)
    expect(`${error.message} ${error.bruto}`).not.toContain('conteudo-da-conversa')
    const clean = await claudeCode(script([], 143))
      .responde(base)
      .catch((e) => e)
    expect(error.codigo).toBe(clean.codigo)
  })
})
