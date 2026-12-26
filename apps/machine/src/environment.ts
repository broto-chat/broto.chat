import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { safeEnvironment } from '@broto/types'

export function agentEnvironment(o: {
  pasta: string
  computador: boolean
  display: number | null
  extra?: Record<string, string> | undefined
}): Record<string, string> {
  const base = safeEnvironment(process.env) as Record<string, string>
  const own: Record<string, string> = {}
  if (!o.computador) {
    const globais = join(o.pasta, '.npm-global')
    own.HOME = o.pasta
    own.NPM_CONFIG_PREFIX = globais
    own.PATH = [
      join(globais, 'bin'),
      join(o.pasta, '.local', 'bin'),
      join(o.pasta, '.bun', 'bin'),
      join(o.pasta, 'compartilhada', '.ferramentas', 'bin'),
      base.PATH,
    ]
      .filter(Boolean)
      .join(':')
    own.COREPACK_ENABLE_DOWNLOAD_PROMPT = '0'
  }
  if (!base.LANG && process.platform !== 'win32')
    own.LANG = process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8'
  return {
    ...base,
    ...own,
    ...(o.display !== null ? { DISPLAY: `:${o.display}` } : {}),
    ...(o.extra ?? {}),
  }
}

const version = (cmd: string, args: string[], defaultValue: RegExp) => {
  try {
    const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 3000 })
    if (r.status !== 0) return null
    return defaultValue.exec(`${r.stdout}${r.stderr}`)?.[1] ?? ''
  } catch {
    return null
  }
}

export function installedPrograms(): string[] {
  if (process.platform === 'win32') return []
  const findings: string[] = []
  const has = (n: string) => Boolean(Bun.which(n))
  const node = has('node') ? version('node', ['--version'], /v?(\d+\.\d+)/) : null
  if (node !== null) findings.push(node ? `node ${node}` : 'node')
  for (const n of ['npm', 'pnpm', 'yarn', 'bun']) if (has(n)) findings.push(n)
  const py = has('python3') ? version('python3', ['--version'], /(\d+\.\d+)/) : null
  if (py !== null) findings.push(py ? `python3 ${py}` : 'python3')
  if (has('pip3') || has('pip')) findings.push('pip')
  for (const n of ['git', 'gcc', 'make', 'docker', 'go', 'cargo', 'java', 'brew'])
    if (has(n)) findings.push(n)
  if (has('apt-get')) {
    if (process.getuid?.() === 0) findings.push('apt (root)')
    else if (has('sudo') && spawnSync('sudo', ['-n', 'true'], { timeout: 3000 }).status === 0)
      findings.push('sudo apt')
  }
  return findings
}
