const two = (n: number) => String(n).padStart(2, '0')

export interface BuildParts {
  versao: string
  commit?: string
  data?: string
}

export function buildParts(e: {
  versao?: string
  build?: { commit?: string; data?: string }
}): BuildParts | null {
  const commit = /^[0-9a-f]{4,40}$/i.test(e.build?.commit ?? '') ? e.build?.commit?.slice(0, 7) : undefined
  const t = e.build?.data ? new Date(e.build.data) : null
  const data =
    t && !Number.isNaN(t.getTime())
      ? `${two(t.getDate())}/${two(t.getMonth() + 1)} ${two(t.getHours())}:${two(t.getMinutes())}`
      : undefined
  if (!e.versao && !commit && !data) return null
  return { versao: e.versao ?? '', commit, data }
}

export function textForCopy(p: BuildParts): string {
  return [p.versao, p.commit && `build ${p.commit}`].filter(Boolean).join(' ')
}
