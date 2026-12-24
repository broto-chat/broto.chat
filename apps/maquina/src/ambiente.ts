import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { safeEnvironment } from '@broto/tipos'

export function ambienteDoAgente(o: {
  pasta: string
  computador: boolean
  display: number | null
  extra?: Record<string, string> | undefined
}): Record<string, string> {
  const base = safeEnvironment(process.env) as Record<string, string>
  const proprio: Record<string, string> = {}
  if (!o.computador) {
    const globais = join(o.pasta, '.npm-global')
    proprio.HOME = o.pasta
    proprio.NPM_CONFIG_PREFIX = globais
    proprio.PATH = [
      join(globais, 'bin'),
      join(o.pasta, '.local', 'bin'),
      join(o.pasta, '.bun', 'bin'),
      join(o.pasta, 'compartilhada', '.ferramentas', 'bin'),
      base.PATH,
    ]
      .filter(Boolean)
      .join(':')
    proprio.COREPACK_ENABLE_DOWNLOAD_PROMPT = '0'
  }
  if (!base.LANG && process.platform !== 'win32')
    proprio.LANG = process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8'
  return {
    ...base,
    ...proprio,
    ...(o.display !== null ? { DISPLAY: `:${o.display}` } : {}),
    ...(o.extra ?? {}),
  }
}

const versao = (cmd: string, args: string[], padrao: RegExp) => {
  try {
    const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 3000 })
    if (r.status !== 0) return null
    return padrao.exec(`${r.stdout}${r.stderr}`)?.[1] ?? ''
  } catch {
    return null
  }
}

export function programasInstalados(): string[] {
  if (process.platform === 'win32') return []
  const achados: string[] = []
  const tem = (n: string) => Boolean(Bun.which(n))
  const node = tem('node') ? versao('node', ['--version'], /v?(\d+\.\d+)/) : null
  if (node !== null) achados.push(node ? `node ${node}` : 'node')
  for (const n of ['npm', 'pnpm', 'yarn', 'bun']) if (tem(n)) achados.push(n)
  const py = tem('python3') ? versao('python3', ['--version'], /(\d+\.\d+)/) : null
  if (py !== null) achados.push(py ? `python3 ${py}` : 'python3')
  if (tem('pip3') || tem('pip')) achados.push('pip')
  for (const n of ['git', 'gcc', 'make', 'docker', 'go', 'cargo', 'java', 'brew']) if (tem(n)) achados.push(n)
  if (tem('apt-get')) {
    if (process.getuid?.() === 0) achados.push('apt (root)')
    else if (tem('sudo') && spawnSync('sudo', ['-n', 'true'], { timeout: 3000 }).status === 0)
      achados.push('sudo apt')
  }
  return achados
}
