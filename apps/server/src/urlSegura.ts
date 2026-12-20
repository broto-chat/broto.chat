export const urlInsegura = (url: string): boolean => {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return true
  }
  if (u.protocol === 'https:') return false
  if (u.protocol !== 'http:') return true
  const h = u.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (h === 'localhost' || h.endsWith('.localhost') || h === '::1' || h === '0.0.0.0') return false
  if (/^127\./.test(h)) return false
  if (h.endsWith('.ts.net')) return false
  const ipDaTailnet = h.match(/^100\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/)
  if (ipDaTailnet && Number(ipDaTailnet[1]) >= 64 && Number(ipDaTailnet[1]) <= 127) return false
  return true
}
