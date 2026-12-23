import { classificaSaidaDeCli } from '../erroDeConta'
import type { Pedido, Provedor, Resposta } from '../historico'
import { entradaDe } from './anthropic'

const LOGIN_DE_FORA = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'CLAUDE_CODE_OAUTH_TOKEN',
  'CLAUDE_CONFIG_DIR',
]

export const COMPACTA_AO_CHEGAR_EM_TOKENS = '200000'

const ESFORCO: Record<string, string> = { low: 'low', medium: 'medium', high: 'high' }

export function modeloLeve(modelo: string) {
  return /haiku|sonnet/i.test(modelo) ? modelo : 'sonnet'
}

function argumentosLeves(bin: string, p: Pedido, turno: string) {
  return [
    bin,
    '-p',
    turno,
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
    modeloLeve(p.modelo),
  ]
}

function argumentosCompletos(bin: string, p: Pedido, turno: string) {
  const args = [
    bin,
    '-p',
    turno,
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
  const esforco = p.esforco ? ESFORCO[p.esforco] : undefined
  if (esforco) args.push('--effort', esforco)
  if (p.ponte) {
    const mcp = {
      mcpServers: {
        broto: { type: 'http', url: p.ponte.url, headers: { Authorization: `Bearer ${p.ponte.token}` } },
      },
    }
    args.push('--mcp-config', JSON.stringify(mcp), '--allowedTools', 'mcp__broto')
    if (p.ponte.semNativas?.length) args.push('--disallowedTools', p.ponte.semNativas.join(','))
  }
  return args
}

export function claudeCode(bin: string, o: { pasta?: string } = {}): Provedor {
  return {
    async responde(p: Pedido): Promise<Resposta> {
      const ultimo = [...p.turnos].reverse().find((t) => t.papel === 'usuario')
      const turno = ultimo && ultimo.papel === 'usuario' ? ultimo.texto : ''
      const args = p.leve ? argumentosLeves(bin, p, turno) : argumentosCompletos(bin, p, turno)
      const proc = Bun.spawn(args, {
        cwd: p.pasta,
        stdout: 'pipe',
        stderr: 'pipe',
        env: {
          CLAUDE_CODE_AUTO_COMPACT_WINDOW: COMPACTA_AO_CHEGAR_EM_TOKENS,
          ...(o.pasta
            ? Object.fromEntries(Object.entries(process.env).filter(([k]) => !LOGIN_DE_FORA.includes(k)))
            : process.env),
          ...(o.pasta ? { CLAUDE_CONFIG_DIR: o.pasta } : {}),
          MCP_TOOL_TIMEOUT: String(30 * 60_000 + 30_000),
          ENABLE_TOOL_SEARCH: 'false',
        },
      })
      if (p.sinal?.aborted) proc.kill()
      else p.sinal?.addEventListener('abort', () => proc.kill(), { once: true })
      const [saida, erro, codigo] = await Promise.all([
        new Response(proc.stdout).text(),
        new Response(proc.stderr).text(),
        proc.exited,
      ])
      if (codigo !== 0) throw classificaSaidaDeCli('Claude Code', codigo, saida, erro)
      try {
        const d = JSON.parse(saida) as {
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
            entrada: entradaDe(d.usage && { ...d.usage, input_tokens: d.usage.input_tokens ?? 0 }),
            saida: d.usage?.output_tokens ?? 0,
          },
        }
      } catch {
        return { texto: saida.trim(), chamadas: [], uso: { entrada: 0, saida: 0 } }
      }
    },
  }
}
