import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { processEnvironment } from '@broto/config'
import { classifyCliOutput } from '../accountError'
import type { Provider, RequestRecord, ResponseRecord } from '../history'
import { inputOf } from './anthropic'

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

function modelArguments(p: RequestRecord) {
  const args: string[] = []
  if (p.modelo && p.modelo !== 'default' && p.modelo !== 'padrão') args.push('--model', p.modelo)
  const effort = p.esforco ? EFFORT[p.esforco] : undefined
  if (effort) args.push('--effort', effort)
  return args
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
    'json',
    '--strict-mcp-config',
    '--disable-slash-commands',
    ...(p.mantemModelo ? modelArguments(p) : ['--model', lightModel(p.modelo)]),
  ]
}

function writeRunFiles(p: RequestRecord) {
  const folder = mkdtempSync(join(tmpdir(), 'broto-claude-'))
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
    'json',
    '--permission-mode',
    'acceptEdits',
    '--setting-sources',
    'user',
    '--strict-mcp-config',
    '--disable-slash-commands',
    ...modelArguments(p),
  ]
  if (bridgeConfig) {
    args.push('--mcp-config', bridgeConfig, '--allowedTools', 'mcp__broto')
    if (p.ponte?.semNativas?.length) args.push('--disallowedTools', p.ponte.semNativas.join(','))
  }
  return args
}

export function claudeCode(bin: string, o: { pasta?: string; withheld?: readonly string[] } = {}): Provider {
  return {
    async responde(p: RequestRecord): Promise<ResponseRecord> {
      const last = [...p.turnos].reverse().find((t) => t.papel === 'usuario')
      const turn = last && last.papel === 'usuario' ? last.texto : ''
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
      if (code !== 0) throw classifyCliOutput('Claude Code', code, output, error)
      try {
        const d = JSON.parse(output) as {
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
        return { texto: output.trim(), chamadas: [], uso: { entrada: 0, saida: 0 } }
      }
    },
  }
}
