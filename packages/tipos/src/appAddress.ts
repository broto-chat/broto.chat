export function withoutAllGroup(url: string): string {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return url
  }
  const groups = u.searchParams.get('toolsets')
  if (groups === null || !groups.split(',').some((g) => g.trim().toLowerCase() === 'all')) return url
  u.searchParams.delete('toolsets')
  return u.toString()
}
