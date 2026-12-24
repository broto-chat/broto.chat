export function firstLink(text: string, ownOrigin = ''): string | null {
  const clean = text.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/`[^`\n]*`/g, ' ')
  for (const m of clean.matchAll(/https?:\/\/[^\s<>"')\]]+/g)) {
    const url = m[0].replace(/[.,;:!?]+$/, '')
    try {
      const u = new URL(url)
      if (!u.hostname.includes('.') && u.hostname !== 'localhost') continue
      if (ownOrigin && u.origin === ownOrigin) continue
      return u.toString()
    } catch {}
  }
  return null
}
