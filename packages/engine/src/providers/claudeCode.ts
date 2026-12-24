import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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

function lightArguments(bin: string, p: RequestRecord, turn: string) {
  return [
    bin,
    '-p',
    '--system-prompt',
    p.sistema,
    '--tools',
    '',
    '--setting-sources',
    '',
    '--no-session-persistence',
    '--output-format',
    'json',
    '--strict-mcp-config',
    '--disable-slash-commands',
    '--model',
    lightModel(p.modelo),
    '--',
    turn,
  ]
}

function bridgeSettings(ponte: NonNullable<RequestRecord['ponte']>) {
  return JSON.stringify({
    mcpServers: {
      broto: { type: 'http', url: ponte.url, headers: { Authorization: `Bearer ${ponte.token}` } },
    },
  })
}

function completeArguments(bin: string, p: RequestRecord, turn: string, mcpFile: string | null) {
  const args = [
    bin,
    '-p',
    '--append-system-prompt',
    p.sistema,
    '--output-format',
    'json',
    '--permission-mode',
    'acceptEdits',
    '--strict-mcp-config',
    '--disable-slash-commands',
  ]
  if (p.modelo && p.modelo !== 'default' && p.modelo !== 'padrão') args.push('--model', p.modelo)
  const effort = p.esforco ? EFFORT[p.esforco] : undefined
  if (effort) args.push('--effort', effort)
  if (p.ponte && mcpFile) {
    args.push('--mcp-config', mcpFile, '--allowedTools', 'mcp__broto')
    if (p.ponte.semNativas?.length) args.push('--disallowedTools', p.ponte.semNativas.join(','))
  }
  args.push('--', turn)
  return args
}

export function claudeCode(bin: string, o: { pasta?: string } = {}): Provider {
  return {
    async responde(p: RequestRecord): Promise<ResponseRecord> {
      const last = [...p.turnos].reverse().find((t) => t.papel === 'usuario')
      const turn = last && last.papel === 'usuario' ? last.texto : ''
      const folder = p.ponte && !p.leve ? await mkdtemp(join(tmpdir(), 'broto-claude-')) : null
      try {
        const mcpFile = folder ? join(folder, 'mcp.json') : null
        if (mcpFile && p.ponte) await writeFile(mcpFile, bridgeSettings(p.ponte), { mode: 0o600, flag: 'wx' })
        const args = p.leve ? lightArguments(bin, p, turn) : completeArguments(bin, p, turn, mcpFile)
        const proc = Bun.spawn(args, {
          cwd: p.pasta,
          stdout: 'pipe',
          stderr: 'pipe',
          env: {
            CLAUDE_CODE_AUTO_COMPACT_WINDOW: COMPACT_AT_TOKENS,
            ...(o.pasta
              ? Object.fromEntries(Object.entries(process.env).filter(([k]) => !OUTSIDE_LOGIN.includes(k)))
              : process.env),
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
      } finally {
        if (folder) await rm(folder, { recursive: true, force: true })
      }
    },
  }
}
