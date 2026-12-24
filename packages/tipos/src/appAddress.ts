export function semTodosOsGrupos(url: string): string {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return url
  }
  const grupos = u.searchParams.get('toolsets')
  if (grupos === null || !grupos.split(',').some((g) => g.trim().toLowerCase() === 'all')) return url
  u.searchParams.delete('toolsets')
  return u.toString()
}
