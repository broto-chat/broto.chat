type Clock = ReturnType<typeof setTimeout>

export interface Clocks {
  aCada: (f: () => void, ms: number) => void
  depois: (f: () => void, ms: number) => void
  para: () => void
}

export function createClocks(): Clocks {
  const intervals = new Set<Clock>()
  const waits = new Set<Clock>()
  let stopped = false
  return {
    aCada(f, ms) {
      if (stopped) return
      const t = setInterval(f, ms)
      t.unref?.()
      intervals.add(t)
    },
    depois(f, ms) {
      if (stopped) return
      const t = setTimeout(() => {
        waits.delete(t)
        f()
      }, ms)
      t.unref?.()
      waits.add(t)
    },
    para() {
      stopped = true
      for (const t of intervals) clearInterval(t)
      for (const t of waits) clearTimeout(t)
      intervals.clear()
      waits.clear()
    },
  }
}

export interface Encerravel {
  encerra: () => unknown
}

export async function endEverything(clocks: Clocks, parts: readonly Encerravel[]) {
  clocks.para()
  await Promise.all(parts.map((p) => p.encerra()))
}
