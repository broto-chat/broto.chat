const INSTALL_BUILD_TEST_OR_CLONE =
  /\b(?:npm|pnpm|yarn|bun)\s+(?:i|install|ci|add)\b|\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|build|typecheck|lint|check|verificar|tsc|app:\w+|prova|explorar)\b|\bbun\s+test\b|\bnpx\s+(?:tsc|jest|vitest|playwright|next\s+build)\b|\b(?:jest|vitest|playwright\s+test|tsc\b(?!\s+--version)|cargo\s+(?:build|test|clippy)|go\s+(?:build|test|vet)\s|pytest\b|ruff\s+check\b|make\s+(?:test|lint)\b|gradle\w*\s|xcodebuild|docker\s+build)|\bgit\s+clone\b|\bempacota\b/

export const isHeavy = (command: string) => INSTALL_BUILD_TEST_OR_CLONE.test(command)

export const HEAVY_SLOTS = 2
const STUCK_SLOT_IF_DROP_IN_MS = 45 * 60_000

interface Slot {
  quem: string
  oQue: string
  desde: number
}

export class LoadBrake {
  private readonly ocupadasPorMaquina = new Map<string, Map<string, Slot>>()

  constructor(private readonly vagas = HEAVY_SLOTS) {}

  private ofMachine(key: string, t = Date.now()) {
    let m = this.ocupadasPorMaquina.get(key)
    if (!m) {
      m = new Map()
      this.ocupadasPorMaquina.set(key, m)
    }
    for (const [id, v] of m) if (t - v.desde > STUCK_SLOT_IF_DROP_IN_MS) m.delete(id)
    return m
  }

  attempt(key: string, id: string, who: string, oThat: string) {
    const m = this.ofMachine(key)
    if (m.has(id)) return true
    if (m.size >= this.vagas) return false
    m.set(id, { quem: who, oQue: oThat.slice(0, 60), desde: Date.now() })
    return true
  }

  passReserveForProcess(old: string, fresh: string) {
    for (const m of this.ocupadasPorMaquina.values()) {
      const v = m.get(old)
      if (!v) continue
      m.delete(old)
      m.set(fresh, v)
    }
  }

  release(id: string) {
    for (const m of this.ocupadasPorMaquina.values()) m.delete(id)
  }

  whoUse(key: string) {
    return [...this.ofMachine(key).values()].map((v) => `${v.quem} (${v.oQue})`)
  }

  async wait(
    key: string,
    id: string,
    who: string,
    oThat: string,
    o: { sinal?: AbortSignal | undefined; maxMs?: number; passoMs?: number } = {},
  ) {
    const end = Date.now() + (o.maxMs ?? 10 * 60_000)
    while (!this.attempt(key, id, who, oThat)) {
      if (o.sinal?.aborted || Date.now() >= end) return false
      await Bun.sleep(o.passoMs ?? 1000)
    }
    return true
  }
}

export const brake = new LoadBrake()

export const MINIMUM_DISK_KB = 3 * 1024 * 1024

export function withCheckedDisk(command: string, minimumKb = MINIMUM_DISK_KB) {
  return (
    `livre=$(df -Pk . 2>/dev/null | awk 'NR==2{print $4}'); ` +
    `if [ -n "$livre" ] && [ "$livre" -lt ${minimumKb} ]; then ` +
    `echo "[broto] disk almost full: $((livre / 1024)) MB free. Before installing, building or testing, delete what you do not use: node_modules and builds of old copies, and copies that already became a PR (remover_copia)." >&2; exit 75; fi\n` +
    command
  )
}

export const withPipefail = (command: string) =>
  `(set -o pipefail) 2>/dev/null && set -o pipefail\n${command}`

const SAVE_COMMON_STASH_OR_TAKE =
  /\bgit\s+stash(?:\s+(?:push|save|pop|-u|--include-untracked|-k|--keep-index|-a|--all|-m)\b|\s*(?:$|[;&|)]))/m

export function blockedStash(command: string) {
  if (!SAVE_COMMON_STASH_OR_TAKE.test(command)) return null
  return (
    "git stash is blocked: the stash is shared by all copies of the repository, and one agent's work has " +
    "already ended up in another's copy. To set changes aside, make a temporary commit on your branch " +
    '(git add -A && git commit -m "wip"; then git reset --soft HEAD~1). To recover something already in the ' +
    'stash, use git stash list and git stash apply <sha>, checking that it is yours.'
  )
}
