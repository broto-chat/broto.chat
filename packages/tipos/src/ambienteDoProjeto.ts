export interface PassoDoAmbiente {
  nome: string
  confere: string
  instala: string
}

export interface AmbienteDoProjeto {
  node?: string
  preparar?: PassoDoAmbiente[]
}

export const MARCA_DO_PATH = '@@broto-path '
export const MAX_PASSOS_DO_AMBIENTE = 20

const VERSAO_NODE = /^\d{1,3}(\.\d{1,3}){0,2}$/
const NOME_DO_PASSO = /^[\w.+-]{1,40}$/

const texto = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0

export function problemasNoAmbiente(bruto: unknown): string[] {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return ['ambiente must be an object']
  const a = bruto as Record<string, unknown>
  const erros: string[] = []
  if (a.node !== undefined && !(typeof a.node === 'string' && VERSAO_NODE.test(a.node)))
    erros.push('ambiente.node is a version like "22", "22.11" or "22.11.0"')
  if (a.preparar === undefined) return erros
  if (!Array.isArray(a.preparar)) return [...erros, 'ambiente.preparar must be a list']
  if (a.preparar.length > MAX_PASSOS_DO_AMBIENTE)
    erros.push(`ambiente.preparar has at most ${MAX_PASSOS_DO_AMBIENTE} steps`)
  a.preparar.forEach((p, i) => {
    const x = (p ?? {}) as Record<string, unknown>
    if (!(typeof x.nome === 'string' && NOME_DO_PASSO.test(x.nome)))
      erros.push(`ambiente.preparar[${i}]: short name, without spaces, like "jq"`)
    if (!texto(x.confere))
      erros.push(`ambiente.preparar[${i}]: missing confere (a command that exits 0 when it is already ready)`)
    if (!texto(x.instala)) erros.push(`ambiente.preparar[${i}]: missing instala`)
  })
  return erros
}

const scriptDoNode = (versao: string) => `
broto_node() {
  v='${versao}'
  case "$(uname -s)" in Linux) so=linux ;; Darwin) so=darwin ;; *) echo "ambiente: the official Node has no build for $(uname -s)"; return 3 ;; esac
  case "$(uname -m)" in x86_64|amd64) arq=x64 ;; aarch64|arm64) arq=arm64 ;; *) echo "ambiente: the official Node has no build for $(uname -m)"; return 3 ;; esac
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
    command -v curl >/dev/null 2>&1 || { echo "ambiente: falta o curl para baixar o Node $v"; return 4; }
    ver="$(curl -fsSL https://nodejs.org/dist/index.tab | awk -v p="v$v." 'NR > 1 && index($1 ".", p) == 1 { print $1; exit }')"
    [ -n "$ver" ] || { echo "ambiente: nodejs.org has no version $v"; return 4; }
    arquivo="node-$ver-$so-$arq.tar.gz"
    soma="$(curl -fsSL "https://nodejs.org/dist/$ver/SHASUMS256.txt" | awk -v a="$arquivo" '$2 == a { print $1 }')"
    [ -n "$soma" ] || { echo "ambiente: nodejs.org did not publish the hash of $arquivo"; return 4; }
    tmp="$base/.$arquivo.$$"
    curl -fsSL -o "$tmp" "https://nodejs.org/dist/$ver/$arquivo" || { rm -f "$tmp"; echo "ambiente: could not download $arquivo"; return 4; }
    if command -v sha256sum >/dev/null 2>&1; then lida="$(sha256sum "$tmp" | cut -d' ' -f1)"; else lida="$(shasum -a 256 "$tmp" | cut -d' ' -f1)"; fi
    [ "$lida" = "$soma" ] || { rm -f "$tmp"; echo "ambiente: $arquivo does not match the SHASUMS256.txt from nodejs.org"; return 4; }
    tar -xzf "$tmp" -C "$base" || { rm -f "$tmp"; echo "ambiente: could not open $arquivo"; return 4; }
    rm -f "$tmp"
    achado="$base/node-$ver-$so-$arq"
  fi
  PATH="$achado/bin:$PATH"
  echo "${MARCA_DO_PATH}$achado/bin"
  echo "ambiente: Node $("$achado/bin/node" --version) em $achado"
}
broto_node || exit $?
`

const aspasSimples = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`

const scriptDoPasso = (p: PassoDoAmbiente) => `
if ! ( ${p.confere} ) >/dev/null 2>&1; then
  echo ${aspasSimples(`ambiente: preparing ${p.nome}`)}
  ( ${p.instala} ) || { echo ${aspasSimples(`ambiente: the instala of ${p.nome} failed`)}; exit 5; }
  ( ${p.confere} ) >/dev/null 2>&1 || { echo ${aspasSimples(`ambiente: after instala, the confere of ${p.nome} still fails`)}; exit 5; }
fi
`

export function scriptDoAmbiente(a: AmbienteDoProjeto): string {
  return [a.node ? scriptDoNode(a.node) : '', ...(a.preparar ?? []).map(scriptDoPasso)].join('')
}

export const pathDoAmbiente = (saida: string) =>
  saida
    .split('\n')
    .filter((l) => l.startsWith(MARCA_DO_PATH))
    .map((l) => l.slice(MARCA_DO_PATH.length).trim())
    .filter(Boolean)

export const comPathDoAmbiente = (comando: string, path: string[]) =>
  path.length ? `export PATH=${path.map(aspasSimples).join(':')}:"$PATH" && ${comando}` : comando
