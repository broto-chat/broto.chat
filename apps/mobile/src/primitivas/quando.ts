export function quando(t: number, agora = Date.now()) {
  const d = agora - t
  if (d < 60_000) return 'agora'
  if (d < 3_600_000) return `há ${Math.floor(d / 60_000)} min`
  const a = new Date(t)
  const h = new Date(agora)
  if (a.toDateString() === h.toDateString())
    return `${String(a.getHours()).padStart(2, '0')}:${String(a.getMinutes()).padStart(2, '0')}`
  const ontem = new Date(agora - 86_400_000)
  if (a.toDateString() === ontem.toDateString()) return 'ontem'
  return `${String(a.getDate()).padStart(2, '0')}/${String(a.getMonth() + 1).padStart(2, '0')}`
}
