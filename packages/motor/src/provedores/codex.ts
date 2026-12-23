import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ambienteDoProcesso } from '@broto/config'
import { classificaSaidaDeCli } from '../erroDeConta'
import type { Pedido, Provedor, Resposta } from '../historico'

const LOGIN_DE_FORA = ['OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN', 'CODEX_HOME']
const ESFORCO: Record<string, string> = { low: 'low', medium: 'medium', high: 'high' }
const VAR_DA_PONTE = 'BROTO_PONTE_TOKEN'
const ESPERA_DA_FERRAMENTA_S = 30 * 60 + 30

export interface ContaDoCodex {
  pasta?: string
  chave?: string
}

export interface UsoDoCodex {
  entrada: number
  saida: number
}

export function leEventos(jsonl: string): { uso: UsoDoCodex; erro: string | null } {
  const uso = { entrada: 0, saida: 0 }
  let erro: string | null = null
  for (const linha of jsonl.split('\n')) {
    if (!linha.trim().startsWith('{')) continue
    let e: {
      type?: string
      message?: string
      error?: { message?: string }
      usage?: { input_tokens?: number; cached_input_tokens?: number; output_tokens?: number }
    }
    try {
      e = JSON.parse(linha)
    } catch {
      continue
    }
    if (e.type === 'turn.completed' && e.usage) {
      const entrada = e.usage.input_tokens ?? 0
      const cache = Math.min(entrada, e.usage.cached_input_tokens ?? 0)
      uso.entrada += Math.round(entrada - cache + cache * 0.1)
      uso.saida += e.usage.output_tokens ?? 0
    }
    if (e.type === 'turn.failed' && e.error?.message) erro = e.error.message
    if (e.type === 'error' && e.message) erro = e.message
  }
  return { uso, erro }
}

export function argumentosDoCodex(bin: string, p: Pedido, ultima: string): string[] {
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
  args.push('-o', ultima)
  const naMaquina = p.ponte?.semNativas?.includes('Write') ?? false
  if (naMaquina) args.push('-s', 'read-only')
  else args.push('-s', 'workspace-write', '-c', 'sandbox_workspace_write.network_access=true')
  if (p.modelo && p.modelo !== 'default' && p.modelo !== 'padrão') args.push('-m', p.modelo)
  const esforco = p.esforco ? ESFORCO[p.esforco] : undefined
  if (esforco) args.push('-c', `model_reasoning_effort="${esforco}"`)
  if (p.ponte) {
    args.push(
      '-c',
      `mcp_servers.broto.url=${JSON.stringify(p.ponte.url)}`,
      '-c',
      `mcp_servers.broto.bearer_token_env_var="${VAR_DA_PONTE}"`,
      '-c',
      `mcp_servers.broto.tool_timeout_sec=${ESPERA_DA_FERRAMENTA_S}`,
    )
  }
  args.push('-')
  return args
}

export function ambienteDoCodex(p: Pedido, o: ContaDoCodex): Record<string, string | undefined> {
  const por: Record<string, string> = {}
  if (p.ponte) por[VAR_DA_PONTE] = p.ponte.token
  if (o.pasta) por.CODEX_HOME = o.pasta
  if (o.chave) por.CODEX_API_KEY = o.chave
  return ambienteDoProcesso(o.pasta || o.chave ? LOGIN_DE_FORA : [], por)
}

export function codex(bin: string, o: ContaDoCodex = {}): Provedor {
  return {
    async responde(p: Pedido): Promise<Resposta> {
      const ultimo = [...p.turnos].reverse().find((t) => t.papel === 'usuario')
      const prompt = `${p.sistema}\n\n${ultimo && ultimo.papel === 'usuario' ? ultimo.texto : ''}`
      const pastaTemp = await mkdtemp(join(tmpdir(), 'broto-codex-'))
      const ultima = join(pastaTemp, 'ultima.txt')
      try {
        const proc = Bun.spawn(argumentosDoCodex(bin, p, ultima), {
          cwd: p.pasta,
          stdin: 'pipe',
          stdout: 'pipe',
          stderr: 'pipe',
          env: ambienteDoCodex(p, o),
        })
        proc.stdin.write(prompt)
        await proc.stdin.end()
        if (p.sinal?.aborted) proc.kill()
        else p.sinal?.addEventListener('abort', () => proc.kill(), { once: true })
        const [saida, erro, codigo] = await Promise.all([
          new Response(proc.stdout).text(),
          new Response(proc.stderr).text(),
          proc.exited,
        ])
        const eventos = leEventos(saida)
        if (codigo !== 0) throw classificaSaidaDeCli('Codex', codigo, eventos.erro ?? saida, erro)
        const texto = await readFile(ultima, 'utf8').catch(() => '')
        return { texto: texto.trim(), chamadas: [], uso: eventos.uso }
      } finally {
        await rm(pastaTemp, { recursive: true, force: true })
      }
    },
  }
}
