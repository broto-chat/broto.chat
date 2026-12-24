export function missFor(until: number, now = Date.now()) {
  const min = Math.max(0, Math.round((until - now) / 60_000))
  if (min < 60) return `${Math.max(1, min)} min`
  const h = Math.round(min / 60)
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} dias`
}
