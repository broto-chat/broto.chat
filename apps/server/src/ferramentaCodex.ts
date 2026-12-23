import { pastaDoCodex } from '@broto/config'
import { Falha } from './falha'

export const VERSAO_DO_CODEX = '0.179.0'
export const TAMANHO_DO_CODEX_MB = 430

type Roda = (argv: string[], prazoMs: number) => Promise<{ codigo: number; saida: string }>

const rodaDeVerdade: Roda = async (argv, prazoMs) => {
  const p = Bun.spawn(argv, { stdout: 'pipe', stderr: 'pipe', signal: AbortSignal.timeout(prazoMs) })
  const [saida, erro] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()])
  return { codigo: await p.exited, saida: `${saida}\n${erro}` }
}

export async function instalaCodex(dataDir: string, roda: Roda = rodaDeVerdade): Promise<void> {
  const npm = Bun.which('npm')
  if (!npm) throw new Falha('npm is missing on this server, so Codex cannot be installed.')
  const r = await roda(
    [
      npm,
      'install',
      '-g',
      '--prefix',
      pastaDoCodex(dataDir),
      '--no-fund',
      '--no-audit',
      `@openai/codex@${VERSAO_DO_CODEX}`,
    ],
    10 * 60_000,
  )
  if (r.codigo !== 0)
    throw new Falha('Codex did not install: {reason}', {
      reason: r.saida.trim().split('\n').slice(-2).join(' ') || 'o npm falhou',
    })
}
