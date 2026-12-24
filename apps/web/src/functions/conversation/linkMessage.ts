export function messageLink(origin: string, ws: string, conversation: string, message: string) {
  const e = encodeURIComponent
  return `${origin}/w/${e(ws)}/c/${e(conversation)}?m=${e(message)}`
}

export function linkMessage(search: string): string | null {
  const m = new URLSearchParams(search).get('m')
  return m?.trim() ? m.trim() : null
}

export function withoutMessage(path: string, search: string) {
  const p = new URLSearchParams(search)
  p.delete('m')
  const rest = p.toString()
  return rest ? `${path}?${rest}` : path
}
