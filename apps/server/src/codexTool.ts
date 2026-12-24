import { codexFolder } from '@broto/config'
import { Failure } from './failure'

export const CODEX_VERSION = '0.179.0'
export const CODEX_MB_SIZE = 430

type Run = (argv: string[], deadlineMs: number) => Promise<{ codigo: number; saida: string }>

const runForReal: Run = async (argv, deadlineMs) => {
  const p = Bun.spawn(argv, { stdout: 'pipe', stderr: 'pipe', signal: AbortSignal.timeout(deadlineMs) })
  const [output, error] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()])
  return { codigo: await p.exited, saida: `${output}\n${error}` }
}

export async function installCodex(dataDir: string, exec: Run = runForReal): Promise<void> {
  const npm = Bun.which('npm')
  if (!npm) throw new Failure('npm is missing on this server, so Codex cannot be installed.')
  const r = await exec(
    [
      npm,
      'install',
      '-g',
      '--prefix',
      codexFolder(dataDir),
      '--no-fund',
      '--no-audit',
      `@openai/codex@${CODEX_VERSION}`,
    ],
    10 * 60_000,
  )
  if (r.codigo !== 0)
    throw new Failure('Codex did not install: {reason}', {
      reason: r.saida.trim().split('\n').slice(-2).join(' ') || 'o npm falhou',
    })
}
