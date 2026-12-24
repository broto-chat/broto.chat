import type { ClaudeCodeVersion } from '@broto/tipos/versions'
import { comparaVersao } from './saude'

export const registroDoNpm = (pacote: string) => `https://registry.npmjs.org/-/package/${pacote}/dist-tags`
const REGISTRO = registroDoNpm('@anthropic-ai/claude-code')
const SEIS_HORAS = 6 * 3_600_000
const DEZ_MINUTOS = 600_000

export const versaoDoTexto = (texto: string): string | null => texto.match(/\d+\.\d+\.\d+/)?.[0] ?? null

type Roda = (argv: string[], prazoMs: number) => Promise<{ codigo: number; saida: string }>
type Busca = (url: string, o: { signal: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>

const rodaDeVerdade: Roda = async (argv, prazoMs) => {
  const p = Bun.spawn(argv, { stdout: 'pipe', stderr: 'pipe', signal: AbortSignal.timeout(prazoMs) })
  const [saida, erro] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()])
  return { codigo: await p.exited, saida: `${saida}\n${erro}` }
}

export class VersoesClaudeCode {
  private instalada: { valor: string | null; em: number } | null = null
  private nova: { valor: string | null; em: number } | null = null

  constructor(
    private readonly bin: string,
    private readonly roda: Roda = rodaDeVerdade,
    private readonly busca: Busca = fetch,
    private readonly agora: () => number = Date.now,
    private readonly registro: string = REGISTRO,
  ) {}

  private async daInstalada(): Promise<string | null> {
    if (this.instalada && this.agora() - this.instalada.em < DEZ_MINUTOS) return this.instalada.valor
    const r = await this.roda([this.bin, '--version'], 10_000).catch(() => null)
    const valor = r && r.codigo === 0 ? versaoDoTexto(r.saida) : null
    this.instalada = { valor, em: this.agora() }
    return valor
  }

  private async daMaisNova(): Promise<string | null> {
    if (this.nova && this.agora() - this.nova.em < SEIS_HORAS) return this.nova.valor
    const valor = await this.busca(this.registro, { signal: AbortSignal.timeout(4000) })
      .then(async (r) => (r.ok ? ((await r.json()) as { latest?: unknown }).latest : null))
      .then((v) => (typeof v === 'string' ? versaoDoTexto(v) : null))
      .catch(() => null)
    if (valor || !this.nova) this.nova = { valor, em: this.agora() }
    return valor ?? this.nova.valor
  }

  async estado(): Promise<ClaudeCodeVersion> {
    const [instalada, maisNova] = await Promise.all([this.daInstalada(), this.daMaisNova()])
    return {
      instalada,
      maisNova,
      atrasada: Boolean(instalada && maisNova && comparaVersao(maisNova, instalada) > 0),
    }
  }

  async atualiza(): Promise<ClaudeCodeVersion & { saida: string }> {
    const r = await this.roda([this.bin, 'update'], 180_000)
    this.instalada = null
    const estado = await this.estado()
    if (r.codigo !== 0)
      throw new Error(r.saida.trim().split('\n').slice(-3).join(' ') || 'The program did not update.')
    return { ...estado, saida: r.saida.trim().slice(-500) }
  }
}
