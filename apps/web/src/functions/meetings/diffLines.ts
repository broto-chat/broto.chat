export type DiffLine = { tipo: 'igual' | 'saiu' | 'entrou'; texto: string }

export function diffLines(before: string, after: string): DiffLine[] {
  const a = before.replace(/\r/g, '').split('\n')
  const b = after.replace(/\r/g, '').split('\n')
  const n = a.length
  const m = b.length
  const tab: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      (tab[i] as number[])[j] =
        a[i] === b[j]
          ? ((tab[i + 1] as number[])[j + 1] ?? 0) + 1
          : Math.max((tab[i + 1] as number[])[j] ?? 0, (tab[i] as number[])[j + 1] ?? 0)
  const r: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      r.push({ tipo: 'igual', texto: a[i] as string })
      i++
      j++
    } else if (((tab[i + 1] as number[])[j] ?? 0) >= ((tab[i] as number[])[j + 1] ?? 0)) {
      r.push({ tipo: 'saiu', texto: a[i] as string })
      i++
    } else {
      r.push({ tipo: 'entrou', texto: b[j] as string })
      j++
    }
  }
  for (; i < n; i++) r.push({ tipo: 'saiu', texto: a[i] as string })
  for (; j < m; j++) r.push({ tipo: 'entrou', texto: b[j] as string })
  return r
}
