import type { ClaudeCodeVersion } from '@broto/types/versions'
import { compareVersion } from './health'

export const npmRegistry = (bundle: string) => `https://registry.npmjs.org/-/package/${bundle}/dist-tags`
const RECORD = npmRegistry('@anthropic-ai/claude-code')
const SIX_HOURS = 6 * 3_600_000
const TEN_MINUTES = 600_000

export const textVersion = (text: string): string | null => text.match(/\d+\.\d+\.\d+/)?.[0] ?? null

type Run = (argv: string[], deadlineMs: number) => Promise<{ codigo: number; saida: string }>
type Search = (url: string, o: { signal: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>

const runForReal: Run = async (argv, deadlineMs) => {
  const p = Bun.spawn(argv, { stdout: 'pipe', stderr: 'pipe', signal: AbortSignal.timeout(deadlineMs) })
  const [output, error] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()])
  return { codigo: await p.exited, saida: `${output}\n${error}` }
}

export class ClaudeCodeVersions {
  private instalada: { valor: string | null; em: number } | null = null
  private nova: { valor: string | null; em: number } | null = null

  constructor(
    private readonly bin: string,
    private readonly roda: Run = runForReal,
    private readonly busca: Search = fetch,
    private readonly agora: () => number = Date.now,
    private readonly registro: string = RECORD,
  ) {}

  private async installed(): Promise<string | null> {
    if (this.instalada && this.agora() - this.instalada.em < TEN_MINUTES) return this.instalada.valor
    const r = await this.roda([this.bin, '--version'], 10_000).catch(() => null)
    const value = r && r.codigo === 0 ? textVersion(r.saida) : null
    this.instalada = { valor: value, em: this.agora() }
    return value
  }

  private async latest(): Promise<string | null> {
    if (this.nova && this.agora() - this.nova.em < SIX_HOURS) return this.nova.valor
    const value = await this.busca(this.registro, { signal: AbortSignal.timeout(4000) })
      .then(async (r) => (r.ok ? ((await r.json()) as { latest?: unknown }).latest : null))
      .then((v) => (typeof v === 'string' ? textVersion(v) : null))
      .catch(() => null)
    if (value || !this.nova) this.nova = { valor: value, em: this.agora() }
    return value ?? this.nova.valor
  }

  async state(): Promise<ClaudeCodeVersion> {
    const [installed, newer] = await Promise.all([this.installed(), this.latest()])
    return {
      instalada: installed,
      maisNova: newer,
      atrasada: Boolean(installed && newer && compareVersion(newer, installed) > 0),
    }
  }

  async update(): Promise<ClaudeCodeVersion & { saida: string }> {
    const r = await this.roda([this.bin, 'update'], 180_000)
    this.instalada = null
    const state = await this.state()
    if (r.codigo !== 0)
      throw new Error(r.saida.trim().split('\n').slice(-3).join(' ') || 'The program did not update.')
    return { ...state, saida: r.saida.trim().slice(-500) }
  }
}
