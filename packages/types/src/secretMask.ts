const SWAP = '••••'
const MINIMUM = 4
const MINIMUM_SNIPPET = 12

const binary = (bytes: Uint8Array) => {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return s
}
const base64 = (bytes: Uint8Array) => btoa(binary(bytes))
const ofOfUrl = (b: string) => b.replace(/\+/g, '-').replace(/\//g, '_')
const withoutFill = (b: string) => b.replace(/=+$/, '')

function alignedSnippets(bytes: Uint8Array): string[] {
  const snippets: string[] = []
  for (let detour = 0; detour < 3; detour++) {
    const end = detour + Math.floor((bytes.length - detour) / 3) * 3
    if (end <= detour) continue
    const snippet = base64(bytes.subarray(detour, end))
    if (snippet.length >= MINIMUM_SNIPPET) snippets.push(snippet)
  }
  return snippets
}

export function basicCredential(encoded: string): string | null {
  if (encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return null
  try {
    const lightMode = new TextDecoder('utf-8', { fatal: true }).decode(
      Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)),
    )
    return lightMode.includes(':') ? lightMode : null
  } catch {
    return null
  }
}

export const BASIC = /\b(Basic\s+)([A-Za-z0-9+/]+={0,2})/gi

const lineBreakShapes = (value: string) => [
  value,
  value.replace(/[\r\n]+/g, ''),
  value.replace(/\r\n?/g, '\n'),
  value.replace(/\r\n?|\n/g, '\r\n'),
  value.replace(/\s+/g, ' ').trim(),
]

function addressShapes(value: string): string[] {
  const url = encodeURIComponent(value)
  const strict = url.replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
  const form = new URLSearchParams([['v', value]]).toString().slice(2)
  return [url, strict, form]
    .flatMap((u) => [u, u.replace(/%[0-9A-F]{2}/g, (c) => c.toLowerCase())])
    .flatMap((u) => [u, u.replace(/%20/g, '+'), u.replace(/\+/g, '%20')])
}

export function valueShapes(value: string): string[] {
  const shapes = new Set<string>()
  for (const v of /[\r\n]/.test(value) ? lineBreakShapes(value) : [value]) {
    shapes.add(v)
    shapes.add(JSON.stringify(v).slice(1, -1))
    for (const address of addressShapes(v)) shapes.add(address)
  }
  const bytes = new TextEncoder().encode(value)
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  shapes.add(hex)
  shapes.add(hex.toUpperCase())
  const integer = base64(bytes)
  for (const b of [integer, withoutFill(integer), ...alignedSnippets(bytes)]) {
    shapes.add(b)
    shapes.add(ofOfUrl(b))
  }
  return [...shapes]
}

export function valueMask(values: readonly string[], minimum = MINIMUM): (text: string) => string {
  const raw = values.filter((v) => v.length >= minimum)
  const shapes = [...new Set(raw.flatMap((v) => valueShapes(v)))]
    .filter((f) => f.length >= minimum)
    .sort((a, b) => b.length - a.length)
  if (!shapes.length) return (t) => t
  const basicWithValue = (everything: string, prefix: string, encoded: string) => {
    const lightMode = basicCredential(encoded)
    return lightMode && raw.some((v) => lightMode.includes(v)) ? `${prefix}${SWAP}` : everything
  }
  return (text) => {
    let r = text.replace(BASIC, basicWithValue)
    for (const f of shapes) if (r.includes(f)) r = r.split(f).join(SWAP)
    return r
  }
}

export function labelValueMask(values: readonly string[], limit: number): (text: string) => string {
  const shapes = values.filter((v) => v.length >= MINIMUM).flatMap((v) => valueShapes(v))
  return (text) => {
    if (text.length < limit) return text
    let start = text.length
    for (const f of shapes) {
      if (f.length < MINIMUM) continue
      const head = f.slice(0, MINIMUM)
      for (
        let i = text.indexOf(head, Math.max(0, text.length - f.length));
        i >= 0 && i < start;
        i = text.indexOf(head, i + 1)
      )
        if (f.startsWith(text.slice(i))) start = i
    }
    return start < text.length ? `${text.slice(0, start)}${SWAP}` : text
  }
}
