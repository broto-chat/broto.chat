import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { processEnvironment } from '@broto/config'
import type { AccountWindow, AccountWindowKind } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { AccountError, classifyCliOutput } from '../accountError'
import type { Provider, RequestRecord, ResponseRecord } from '../history'
import { inputOf } from './anthropic'
import { cliRequest } from './cliRequest'

const OUTSIDE_LOGIN = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'CLAUDE_CODE_OAUTH_TOKEN',
  'CLAUDE_CONFIG_DIR',
]

export const COMPACT_AT_TOKENS = '200000'

const EFFORT: Record<string, string> = { low: 'low', medium: 'medium', high: 'high' }

export function lightModel(model: string) {
  return /haiku|sonnet/i.test(model) ? model : 'sonnet'
}

function modelArguments(model: string) {
  return model && model !== 'default' && model !== 'padrão' ? ['--model', model] : []
}

function lightArguments(bin: string, p: RequestRecord, systemFile: string) {
  return [
    bin,
    '-p',
    '--system-prompt-file',
    systemFile,
    '--tools',
    '',
    '--setting-sources',
    '',
    '--no-session-persistence',
    '--output-format',
    'stream-json',
    '--verbose',
    '--strict-mcp-config',
    '--disable-slash-commands',
    ...(p.keepModel ? modelArguments(p.modelo) : ['--model', lightModel(p.modelo)]),
  ]
}

function writeRunFiles(p: RequestRecord) {
  const folder = temporaryFolder('broto-claude-')
  try {
    const systemFile = join(folder, 'system.txt')
    writeFileSync(systemFile, p.sistema, { mode: 0o600 })
    if (p.leve || !p.ponte) return { folder, systemFile }
    const bridgeConfig = join(folder, 'mcp.json')
    const { url, token } = p.ponte
    const mcpServers = { broto: { type: 'http', url, headers: { Authorization: `Bearer ${token}` } } }
    writeFileSync(bridgeConfig, JSON.stringify({ mcpServers }), { mode: 0o600 })
    return { folder, systemFile, bridgeConfig }
  } catch (e) {
    rmSync(folder, { recursive: true, force: true })
    throw e
  }
}

function completeArguments(bin: string, p: RequestRecord, systemFile: string, bridgeConfig?: string) {
  const args = [
    bin,
    '-p',
    '--append-system-prompt-file',
    systemFile,
    '--output-format',
    'stream-json',
    '--verbose',
    '--permission-mode',
    'acceptEdits',
    '--setting-sources',
    'user',
    '--strict-mcp-config',
    '--disable-slash-commands',
  ]
  args.push(...modelArguments(p.modelo))
  const effort = p.esforco ? EFFORT[p.esforco] : undefined
  if (effort) args.push('--effort', effort)
  if (bridgeConfig) {
    args.push('--mcp-config', bridgeConfig, '--allowedTools', 'mcp__broto')
    if (p.ponte?.semNativas?.length) args.push('--disallowedTools', p.ponte.semNativas.join(','))
  }
  return args
}

const WINDOWS: Record<string, AccountWindowKind> = { five_hour: 'janela5h', seven_day: 'semana' }

type RateLimitInfo = {
  status?: string
  resetsAt?: number
  unifiedWindows?: Record<string, { utilization?: number; resetsAt?: number }>
}

const inMs = (seconds: unknown) => (typeof seconds === 'number' && seconds > 0 ? seconds * 1000 : null)

function windowsOf(info: RateLimitInfo): AccountWindow[] {
  return Object.entries(info.unifiedWindows ?? {}).flatMap(([name, w]) => {
    const type = WINDOWS[name]
    const used = w?.utilization
    if (!type || typeof used !== 'number' || !Number.isFinite(used) || used < 0) return []
    return [{ tipo: type, percentual: Math.min(100, Math.round(used * 100)), voltaEm: inMs(w.resetsAt) }]
  })
}

export function readClaudeOutput(output: string) {
  let result = ''
  let windows: AccountWindow[] = []
  let blockedUntil: number | null = null
  const loose: string[] = []
  for (const line of output.split('\n')) {
    if (!line.trim()) continue
    try {
      const d = JSON.parse(line) as { type?: string; rate_limit_info?: RateLimitInfo }
      if (d.type === 'rate_limit_event' && d.rate_limit_info) {
        windows = windowsOf(d.rate_limit_info)
        blockedUntil = d.rate_limit_info.status === 'rejected' ? inMs(d.rate_limit_info.resetsAt) : null
      } else if (d.type === 'result' || d.type === undefined) result = line
    } catch {
      if (!line.trimStart().startsWith('{')) loose.push(line)
    }
  }
  return { result: result || loose.join('\n'), windows, blockedUntil }
}

export function claudeCode(
  bin: string,
  o: {
    pasta?: string
    withheld?: readonly string[]
    onWindows?: ((windows: AccountWindow[]) => void) | undefined
  } = {},
): Provider {
  return {
    async responde(p: RequestRecord): Promise<ResponseRecord> {
      const turn = cliRequest(p.turnos)
      const { folder, systemFile, bridgeConfig } = writeRunFiles(p)
      const args = p.leve
        ? lightArguments(bin, p, systemFile)
        : completeArguments(bin, p, systemFile, bridgeConfig)
      const run = async () => {
        const proc = Bun.spawn(args, {
          cwd: p.pasta,
          stdin: new TextEncoder().encode(turn),
          stdout: 'pipe',
          stderr: 'pipe',
          env: {
            CLAUDE_CODE_AUTO_COMPACT_WINDOW: COMPACT_AT_TOKENS,
            ...processEnvironment([...(o.pasta ? OUTSIDE_LOGIN : []), ...(o.withheld ?? [])], {}),
            ...(o.pasta ? { CLAUDE_CONFIG_DIR: o.pasta } : {}),
            MCP_TOOL_TIMEOUT: String(30 * 60_000 + 30_000),
            ENABLE_TOOL_SEARCH: 'false',
          },
        })
        if (p.sinal?.aborted) proc.kill()
        else p.sinal?.addEventListener('abort', () => proc.kill(), { once: true })
        const [output, error, code] = await Promise.all([
          new Response(proc.stdout).text(),
          new Response(proc.stderr).text(),
          proc.exited,
        ])
        return { output, error, code }
      }
      const { output, error, code } = await run().finally(() => {
        rmSync(folder, { recursive: true, force: true })
      })
      const { result, windows, blockedUntil } = readClaudeOutput(output)
      if (windows.length) o.onWindows?.(windows)
      if (code !== 0) {
        const failure = classifyCliOutput('Claude Code', code, result, error)
        if (failure.codigo !== 'limite_esgotado' || failure.voltaEm || !blockedUntil) throw failure
        throw new AccountError(failure.codigo, failure.provedor, failure.bruto, blockedUntil)
      }
      try {
        const d = JSON.parse(result) as {
          result?: string
          usage?: {
            input_tokens?: number
            output_tokens?: number
            cache_creation_input_tokens?: number
            cache_read_input_tokens?: number
          }
        }
        return {
          texto: (d.result ?? '').trim(),
          chamadas: [],
          uso: {
            entrada: inputOf(d.usage && { ...d.usage, input_tokens: d.usage.input_tokens ?? 0 }),
            saida: d.usage?.output_tokens ?? 0,
          },
        }
      } catch {
        return { texto: result.trim(), chamadas: [], uso: { entrada: 0, saida: 0 } }
      }
    },
  }
}
