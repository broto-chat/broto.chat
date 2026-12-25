import { existsSync, mkdirSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, delimiter, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { t } from './i18n'

const SANDBOX = '/usr/bin/sandbox-exec'
const WEB_ADDRESS = /^(https?:\/\/|data:|about:blank$)/i
const SYSTEM_PATH = '/usr/bin:/bin:/usr/sbin:/sbin'
const RESOLVER_SOCKET = '/private/var/run/mDNSResponder'
export const JOB_FLAG = '--guarded-job'

export type StateKind = 'processos' | 'perfis' | 'baixados'

export interface GuardOptions {
  raiz: string
  private: string
  sandbox?: string
  home?: string
  path?: string | undefined
}

function real(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    const parent = dirname(path)
    return parent === path ? path : join(real(parent), basename(path))
  }
}

function systemTemporary(): string {
  const answer = Bun.spawnSync(['/usr/bin/getconf', 'DARWIN_USER_TEMP_DIR'])
  const path = answer.stdout.toString().trim().replace(/\/$/, '')
  return path ? real(path) : ''
}

const literalInRegex = (path: string) => path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const PROGRAM_FOLDERS = ['.rustup', '.local/lib', '.local/share/uv', '.local/share/pnpm']
const BROAD_FOLDERS = ['.config', '.local']
const TOOL_PARTS = [
  'lib',
  'lib64',
  'libexec',
  'include',
  'src',
  'pkg',
  'versions',
  'version',
  'install/global',
  'pyvenv.cfg',
  'release',
  'conf/security',
]
const PRIVATE_IN_PROGRAM_FOLDERS = [
  '.cargo/credentials',
  '.cargo/credentials.toml',
  '.gem/credentials',
  '.local/share/uv/credentials',
]

const inside = (parent: string, path: string) => {
  const rest = relative(parent, path)
  return rest !== '' && rest !== '..' && !rest.startsWith(`..${sep}`) && !isAbsolute(rest)
}

function programFolders(home: string, path: string): string[] {
  const found = PROGRAM_FOLDERS.map((folder) => join(home, folder))
  for (const entry of path.split(delimiter).filter(isAbsolute).map(real)) {
    if (!inside(home, entry)) continue
    const parent = dirname(entry)
    const top = relative(home, entry).split(sep)[0] as string
    const toolRoot =
      ['bin', 'sbin', 'shims'].includes(basename(entry)) &&
      top.startsWith('.') &&
      inside(home, parent) &&
      !BROAD_FOLDERS.some((folder) => parent === join(home, folder))
    found.push(entry)
    if (toolRoot) found.push(...TOOL_PARTS.map((part) => join(parent, part)))
  }
  return [...new Set(found.map(real))]
}

function connectorFolders(): string[] {
  const [program, main] = ownProgram()
  return [real(program as string), ...(main ? [real(resolve(import.meta.dir, '../../..'))] : [])]
}

function ownProgram(): string[] {
  const path = import.meta.path
  if (path.includes('$bunfs') || path.includes('~BUN')) return [process.execPath]
  return [process.execPath, path.endsWith('.js') ? path : join(import.meta.dir, 'main.ts')]
}

export class Guard {
  private hidden: string
  private root: string
  private agents: string
  private shared: string
  private sandbox: string
  private home: string
  private readable: string[]
  private temporary = systemTemporary()

  constructor(o: GuardOptions) {
    for (const folder of ['agentes', 'compartilhada', 'estado/baixados', 'retratos'])
      mkdirSync(join(o.raiz, folder), { recursive: true })
    this.root = real(resolve(o.raiz))
    this.hidden = real(resolve(o.private))
    this.agents = join(this.root, 'agentes')
    this.shared = join(this.root, 'compartilhada')
    this.sandbox = o.sandbox ?? SANDBOX
    this.home = real(resolve(o.home ?? homedir()))
    this.readable = [...programFolders(this.home, o.path ?? ''), ...connectorFolders()]
    if (this.agents.includes('"')) throw new Error(t('guard.unavailable'))
  }

  private profile(writes: string[]): string[] {
    const params: Record<string, string> = {
      HIDDEN: this.hidden,
      AGENTS: this.agents,
      SHARED: this.shared,
      DOWNLOADS: join(this.root, 'estado', 'baixados'),
      RESOLVER: RESOLVER_SOCKET,
      HOME: this.home,
    }
    const programs = this.readable.map((path, i) => {
      params[`PROGRAM${i}`] = path
      return `(allow file-read* (subpath (param "PROGRAM${i}")))`
    })
    const personal = PRIVATE_IN_PROGRAM_FOLDERS.map((file, i) => {
      params[`PERSONAL${i}`] = join(this.home, file)
      return `(deny file-read* (subpath (param "PERSONAL${i}")))`
    })
    const extra = writes.map((path, i) => {
      params[`JOB${i}`] = real(path)
      return `(allow file-read* file-write* (subpath (param "JOB${i}")))`
    })
    const work = '(subpath (param "AGENTS")) (subpath (param "SHARED"))'
    const rules = [
      '(version 1)',
      '(allow default)',
      '(deny file-read* (subpath (param "HOME")))',
      '(allow file-read-metadata (subpath (param "HOME")))',
      ...programs,
      ...personal,
      '(deny file-read* file-write* (subpath (param "HIDDEN")))',
      '(allow file-read-metadata (subpath (param "HIDDEN")))',
      '(deny file-write*)',
      '(allow file-write* (subpath "/dev"))',
      `(allow file-read* file-write* ${work})`,
      '(allow file-read* (subpath (param "DOWNLOADS")))',
      ...(this.temporary
        ? [`(allow file-write* (regex #"^${literalInRegex(this.temporary)}/tmp\\.[A-Za-z0-9]+(/|$)"))`]
        : []),
      ...extra,
      '(deny file-write-unlink (literal (param "AGENTS")) (literal (param "SHARED")))',
      `(deny file-write-create file-write-unlink (regex #"^${literalInRegex(this.agents)}/[^/]+$"))`,
      '(deny network-outbound (remote unix-socket))',
      '(allow network-outbound (remote unix-socket (path-literal (param "RESOLVER"))))',
      '(allow network-outbound (remote unix-socket (subpath (param "AGENTS"))))',
      '(allow network-outbound (remote unix-socket (subpath (param "SHARED"))))',
      '(deny mach-lookup (global-name "com.apple.SecurityServer") (global-name "com.apple.securityd.xpc"))',
      '(deny mach-lookup (global-name "com.apple.cfprefsd.daemon") (global-name "com.apple.cfprefsd.agent"))',
      '(deny lsopen)',
      '(deny appleevent-send)',
      '(deny hid-control)',
      '(deny user-preference-write)',
      '(deny signal)',
      '(allow signal (target same-sandbox))',
    ]
    const defined = Object.entries(params).flatMap(([name, value]) => ['-D', `${name}=${value}`])
    return [...defined, '-p', rules.join('\n')]
  }

  private sandboxed(command: string[], writes: string[] = []): string[] {
    if (!existsSync(this.sandbox)) throw new Error(t('guard.unavailable'))
    return [this.sandbox, ...this.profile(writes), ...command]
  }

  wrap = (command: string[]): string[] =>
    this.sandboxed([
      '/bin/sh',
      '-c',
      '[ -z "$TMPDIR" ] || /bin/mkdir -p "$TMPDIR" 2>/dev/null; exec "$@"',
      'sh',
      ...command,
    ])

  async run<T>(
    job: object,
    o: { writes?: string[]; path?: string | undefined; language?: string } = {},
  ): Promise<T> {
    const p = Bun.spawn(this.sandboxed([...ownProgram(), JOB_FLAG], o.writes), {
      cwd: '/',
      env: { PATH: o.path ?? SYSTEM_PATH },
      stdin: Buffer.from(JSON.stringify({ job, language: o.language })),
      stdout: 'pipe',
      stderr: 'ignore',
    })
    const [output, code] = await Promise.all([new Response(p.stdout).text(), p.exited])
    if (code !== 0) throw new Error(t('guard.path'))
    const answer = JSON.parse(output) as { data?: T; error?: string }
    if (answer.error !== undefined) throw new Error(answer.error)
    return answer.data as T
  }

  portraitsFolder() {
    return join(this.root, 'retratos')
  }

  state(kind: StateKind, agent: string) {
    const folder = join(this.root, 'estado', kind, agent.replace(/[^a-zA-Z0-9_-]/g, ''))
    mkdirSync(folder, { recursive: true })
    return folder
  }

  agentFolder(folder: string) {
    if (real(folder) !== join(this.agents, basename(folder))) throw new Error(t('guard.path'))
  }

  address(url: string) {
    if (!WEB_ADDRESS.test(url)) throw new Error(t('guard.address'))
  }
}

export function guardFor(
  env: Record<string, string | undefined>,
  raiz: string,
  platform: NodeJS.Platform = process.platform,
): Guard | null {
  if (platform !== 'darwin' || !env.BROTO_GUARD) return null
  return new Guard({ raiz, private: env.BROTO_GUARD, path: env.PATH })
}

export const isolatedEnvironment = (folder: string) => ({
  TMPDIR: join(folder, '.tmp'),
  xcrun_db: join(folder, '.tmp', 'xcrun_db'),
})
