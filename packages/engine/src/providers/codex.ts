import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { processEnvironment } from '@broto/config'
import { classifyCliOutput } from '../accountError'
import type { Provider, RequestRecord, ResponseRecord } from '../history'

const OUTSIDE_LOGIN = ['OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN', 'CODEX_HOME']
const EFFORT: Record<string, string> = { low: 'low', medium: 'medium', high: 'high' }
const BRIDGE_VAR = 'BROTO_PONTE_TOKEN'
const TOOL_WAIT_S = 30 * 60 + 30

export interface CodexAccount {
  withheld?: readonly string[]
  pasta?: string
  chave?: string
}

export interface CodexUsage {
  entrada: number
  saida: number
}

export function readEvents(jsonl: string): { uso: CodexUsage; erro: string | null } {
  const usage = { entrada: 0, saida: 0 }
  let error: string | null = null
  for (const line of jsonl.split('\n')) {
    if (!line.trim().startsWith('{')) continue
    let e: {
      type?: string
      message?: string
      error?: { message?: string }
      usage?: { input_tokens?: number; cached_input_tokens?: number; output_tokens?: number }
    }
    try {
      e = JSON.parse(line)
    } catch {
      continue
    }
    if (e.type === 'turn.completed' && e.usage) {
      const input = e.usage.input_tokens ?? 0
      const cache = Math.min(input, e.usage.cached_input_tokens ?? 0)
      usage.entrada += Math.round(input - cache + cache * 0.1)
      usage.saida += e.usage.output_tokens ?? 0
    }
    if (e.type === 'turn.failed' && e.error?.message) error = e.error.message
    if (e.type === 'error' && e.message) error = e.message
  }
  return { uso: usage, erro: error }
}

export function codexArguments(bin: string, p: RequestRecord, lastOne: string): string[] {
  const args = [bin, 'exec', '--json', '--skip-git-repo-check', '--ephemeral', '--ignore-user-config']
  args.push(
    '--disable',
    'apps',
    '--disable',
    'plugins',
    '--disable',
    'browser_use',
    '--disable',
    'computer_use',
  )
  args.push('-o', lastOne)
  const inMachine = p.ponte?.semNativas?.includes('Write') ?? false
  if (inMachine) args.push('-s', 'read-only')
  else args.push('-s', 'workspace-write', '-c', 'sandbox_workspace_write.network_access=true')
  if (p.modelo && p.modelo !== 'default' && p.modelo !== 'padrão') args.push('-m', p.modelo)
  const effort = p.esforco ? EFFORT[p.esforco] : undefined
  if (effort) args.push('-c', `model_reasoning_effort="${effort}"`)
  if (p.ponte) {
    args.push(
      '-c',
      `mcp_servers.broto.url=${JSON.stringify(p.ponte.url)}`,
      '-c',
      `mcp_servers.broto.bearer_token_env_var="${BRIDGE_VAR}"`,
      '-c',
      `mcp_servers.broto.tool_timeout_sec=${TOOL_WAIT_S}`,
    )
  }
  args.push('-')
  return args
}

export function codexEnvironment(p: RequestRecord, o: CodexAccount): Record<string, string | undefined> {
  const by: Record<string, string> = {}
  if (p.ponte) by[BRIDGE_VAR] = p.ponte.token
  if (o.pasta) by.CODEX_HOME = o.pasta
  if (o.chave) by.CODEX_API_KEY = o.chave
  return processEnvironment([...(o.pasta || o.chave ? OUTSIDE_LOGIN : []), ...(o.withheld ?? [])], by)
}

export function codex(bin: string, o: CodexAccount = {}): Provider {
  return {
    async responde(p: RequestRecord): Promise<ResponseRecord> {
      const last = [...p.turnos].reverse().find((t) => t.papel === 'usuario')
      const prompt = `${p.sistema}\n\n${last && last.papel === 'usuario' ? last.texto : ''}`
      const tempFolder = await mkdtemp(join(tmpdir(), 'broto-codex-'))
      const lastOne = join(tempFolder, 'ultima.txt')
      try {
        const proc = Bun.spawn(codexArguments(bin, p, lastOne), {
          cwd: p.pasta,
          stdin: 'pipe',
          stdout: 'pipe',
          stderr: 'pipe',
          env: codexEnvironment(p, o),
        })
        proc.stdin.write(prompt)
        await proc.stdin.end()
        if (p.sinal?.aborted) proc.kill()
        else p.sinal?.addEventListener('abort', () => proc.kill(), { once: true })
        const [output, error, code] = await Promise.all([
          new Response(proc.stdout).text(),
          new Response(proc.stderr).text(),
          proc.exited,
        ])
        const events = readEvents(output)
        if (code !== 0) throw classifyCliOutput('Codex', code, events.erro ?? output, error)
        const text = await readFile(lastOne, 'utf8').catch(() => '')
        return { texto: text.trim(), chamadas: [], uso: events.uso }
      } finally {
        await rm(tempFolder, { recursive: true, force: true })
      }
    },
  }
}
