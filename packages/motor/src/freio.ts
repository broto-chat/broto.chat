const INSTALA_MONTA_TESTA_OU_CLONA =
  /\b(?:npm|pnpm|yarn|bun)\s+(?:i|install|ci|add)\b|\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|build|typecheck|lint|check|verificar|tsc|app:\w+|prova|explorar)\b|\bbun\s+test\b|\bnpx\s+(?:tsc|jest|vitest|playwright|next\s+build)\b|\b(?:jest|vitest|playwright\s+test|tsc\b(?!\s+--version)|cargo\s+(?:build|test|clippy)|go\s+(?:build|test|vet)\s|pytest\b|ruff\s+check\b|make\s+(?:test|lint)\b|gradle\w*\s|xcodebuild|docker\s+build)|\bgit\s+clone\b|\bempacota\b/

export const ehPesado = (comando: string) => INSTALA_MONTA_TESTA_OU_CLONA.test(comando)

export const VAGAS_PESADAS = 2
const VAGA_PRESA_SE_SOLTA_EM_MS = 45 * 60_000

interface Vaga {
  quem: string
  oQue: string
  desde: number
}

export class FreioDeCarga {
  private readonly ocupadasPorMaquina = new Map<string, Map<string, Vaga>>()

  constructor(private readonly vagas = VAGAS_PESADAS) {}

  private daMaquina(chave: string, t = Date.now()) {
    let m = this.ocupadasPorMaquina.get(chave)
    if (!m) {
      m = new Map()
      this.ocupadasPorMaquina.set(chave, m)
    }
    for (const [id, v] of m) if (t - v.desde > VAGA_PRESA_SE_SOLTA_EM_MS) m.delete(id)
    return m
  }

  tenta(chave: string, id: string, quem: string, oQue: string) {
    const m = this.daMaquina(chave)
    if (m.has(id)) return true
    if (m.size >= this.vagas) return false
    m.set(id, { quem, oQue: oQue.slice(0, 60), desde: Date.now() })
    return true
  }

  passaReservaParaProcesso(antigo: string, novo: string) {
    for (const m of this.ocupadasPorMaquina.values()) {
      const v = m.get(antigo)
      if (!v) continue
      m.delete(antigo)
      m.set(novo, v)
    }
  }

  libera(id: string) {
    for (const m of this.ocupadasPorMaquina.values()) m.delete(id)
  }

  quemUsa(chave: string) {
    return [...this.daMaquina(chave).values()].map((v) => `${v.quem} (${v.oQue})`)
  }

  async espera(
    chave: string,
    id: string,
    quem: string,
    oQue: string,
    o: { sinal?: AbortSignal | undefined; maxMs?: number; passoMs?: number } = {},
  ) {
    const fim = Date.now() + (o.maxMs ?? 10 * 60_000)
    while (!this.tenta(chave, id, quem, oQue)) {
      if (o.sinal?.aborted || Date.now() >= fim) return false
      await Bun.sleep(o.passoMs ?? 1000)
    }
    return true
  }
}

export const freio = new FreioDeCarga()

export const DISCO_MINIMO_KB = 3 * 1024 * 1024

export function comDiscoConferido(comando: string, minimoKb = DISCO_MINIMO_KB) {
  return (
    `livre=$(df -Pk . 2>/dev/null | awk 'NR==2{print $4}'); ` +
    `if [ -n "$livre" ] && [ "$livre" -lt ${minimoKb} ]; then ` +
    `echo "[broto] disk almost full: $((livre / 1024)) MB free. Before installing, building or testing, delete what you do not use: node_modules and builds of old copies, and copies that already became a PR (remover_copia)." >&2; exit 75; fi\n` +
    comando
  )
}

export const comPipefail = (comando: string) => `(set -o pipefail) 2>/dev/null && set -o pipefail\n${comando}`

const GUARDA_OU_TIRA_DO_STASH_COMUM =
  /\bgit\s+stash(?:\s+(?:push|save|pop|-u|--include-untracked|-k|--keep-index|-a|--all|-m)\b|\s*(?:$|[;&|)]))/m

export function stashBarrado(comando: string) {
  if (!GUARDA_OU_TIRA_DO_STASH_COMUM.test(comando)) return null
  return (
    "git stash is blocked: the stash is shared by all copies of the repository, and one agent's work has " +
    "already ended up in another's copy. To set changes aside, make a temporary commit on your branch " +
    '(git add -A && git commit -m "wip"; then git reset --soft HEAD~1). To recover something already in the ' +
    'stash, use git stash list and git stash apply <sha>, checking that it is yours.'
  )
}
