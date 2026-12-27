export interface EnvironmentStep {
  name: string
  check: string
  install: string
}

export interface ProjectEnvironment {
  node?: string
  prepare?: EnvironmentStep[]
}

export const PATH_MARK = '@@broto-path '
export const MAX_ENVIRONMENT_STEPS = 20

const NODE_VERSION = /^\d{1,3}(\.\d{1,3}){0,2}$/
const STEP_NAME = /^[\w.+-]{1,40}$/

const text = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0

export function environmentProblems(raw: unknown): string[] {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return ['environment must be an object']
  const a = raw as Record<string, unknown>
  const errors: string[] = []
  if (a.node !== undefined && !(typeof a.node === 'string' && NODE_VERSION.test(a.node)))
    errors.push('environment.node is a version like "22", "22.11" or "22.11.0"')
  if (a.prepare === undefined) return errors
  if (!Array.isArray(a.prepare)) return [...errors, 'environment.prepare must be a list']
  if (a.prepare.length > MAX_ENVIRONMENT_STEPS)
    errors.push(`environment.prepare has at most ${MAX_ENVIRONMENT_STEPS} steps`)
  a.prepare.forEach((p, i) => {
    const x = (p ?? {}) as Record<string, unknown>
    if (!(typeof x.name === 'string' && STEP_NAME.test(x.name)))
      errors.push(`environment.prepare[${i}]: short name, without spaces, like "jq"`)
    if (!text(x.check))
      errors.push(
        `environment.prepare[${i}]: missing check (a command that exits 0 when it is already ready)`,
      )
    if (!text(x.install)) errors.push(`environment.prepare[${i}]: missing install`)
  })
  return errors
}

const nodeScript = (version: string) => `
broto_node() {
  v='${version}'
  case "$(uname -s)" in Linux) so=linux ;; Darwin) so=darwin ;; *) echo "environment: the official Node has no build for $(uname -s)"; return 3 ;; esac
  case "$(uname -m)" in x86_64|amd64) arq=x64 ;; aarch64|arm64) arq=arm64 ;; *) echo "environment: the official Node has no build for $(uname -m)"; return 3 ;; esac
  atual="$(node --version 2>/dev/null || true)"
  case "$atual." in "v$v."*) return 0 ;; esac
  base="\${BROTO_CACHE:-\${XDG_CACHE_HOME:-$HOME/.cache}/broto}/node"
  mkdir -p "$base" || return 4
  for d in "$base"/node-v*-"$so-$arq"; do
    [ -x "$d/bin/node" ] || continue
    n="\${d##*/node-}"; n="\${n%-$so-$arq}"
    case "$n." in "v$v."*) achado="$d" ;; esac
  done
  if [ -z "\${achado:-}" ]; then
    command -v curl >/dev/null 2>&1 || { echo "environment: curl is missing to download Node $v"; return 4; }
    ver="$(curl -fsSL https://nodejs.org/dist/index.tab | awk -v p="v$v." 'NR > 1 && index($1 ".", p) == 1 { print $1; exit }')"
    [ -n "$ver" ] || { echo "environment: nodejs.org has no version $v"; return 4; }
    arquivo="node-$ver-$so-$arq.tar.gz"
    soma="$(curl -fsSL "https://nodejs.org/dist/$ver/SHASUMS256.txt" | awk -v a="$arquivo" '$2 == a { print $1 }')"
    [ -n "$soma" ] || { echo "environment: nodejs.org did not publish the hash of $arquivo"; return 4; }
    tmp="$base/.$arquivo.$$"
    curl -fsSL -o "$tmp" "https://nodejs.org/dist/$ver/$arquivo" || { rm -f "$tmp"; echo "environment: could not download $arquivo"; return 4; }
    if command -v sha256sum >/dev/null 2>&1; then lida="$(sha256sum "$tmp" | cut -d' ' -f1)"; else lida="$(shasum -a 256 "$tmp" | cut -d' ' -f1)"; fi
    [ "$lida" = "$soma" ] || { rm -f "$tmp"; echo "environment: $arquivo does not match the SHASUMS256.txt from nodejs.org"; return 4; }
    tar -xzf "$tmp" -C "$base" || { rm -f "$tmp"; echo "environment: could not open $arquivo"; return 4; }
    rm -f "$tmp"
    achado="$base/node-$ver-$so-$arq"
  fi
  PATH="$achado/bin:$PATH"
  echo "${PATH_MARK}$achado/bin"
  echo "environment: Node $("$achado/bin/node" --version) at $achado"
}
broto_node || exit $?
`

const simpleQuotes = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`

const stepScript = (p: EnvironmentStep) => `
if ! ( ${p.check} ) >/dev/null 2>&1; then
  echo ${simpleQuotes(`environment: preparing ${p.name}`)}
  ( ${p.install} ) || { echo ${simpleQuotes(`environment: the install of ${p.name} failed`)}; exit 5; }
  ( ${p.check} ) >/dev/null 2>&1 || { echo ${simpleQuotes(`environment: after install, the check of ${p.name} still fails`)}; exit 5; }
fi
`

export function environmentScript(a: ProjectEnvironment): string {
  return [a.node ? nodeScript(a.node) : '', ...(a.prepare ?? []).map(stepScript)].join('')
}

export const environmentPath = (output: string) =>
  output
    .split('\n')
    .filter((l) => l.startsWith(PATH_MARK))
    .map((l) => l.slice(PATH_MARK.length).trim())
    .filter(Boolean)

export const environmentWithPath = (command: string, path: string[]) =>
  path.length ? `export PATH=${path.map(simpleQuotes).join(':')}:"$PATH" && ${command}` : command
