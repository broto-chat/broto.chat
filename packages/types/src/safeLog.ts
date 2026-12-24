import { basicCredential } from './secretMask'

const HIDDEN = '[oculto]'

const PATTERNS: [RegExp, string][] = [
  [/(?<![a-z0-9+.-])([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, `$1${HIDDEN}@`],
  [/\b(Bearer)\s+[A-Za-z0-9._~+/=-]{8,}/gi, `$1 ${HIDDEN}`],
  [
    /((?:api[_-]?key|token|secret|segredo|senha|password|passwd|authorization|cookie)["']?\s*[:=]\s*["']?(?:(?:Basic|Bearer)\s+)?)[^\s"',;}]+/gi,
    `$1${HIDDEN}`,
  ],
  [/brt_[A-Za-z0-9_-]+/g, HIDDEN],
  [/\bbm_[A-Za-z0-9_-]+/g, HIDDEN],
  [/(?<![A-Za-z0-9])(bot)?\d{6,12}:[A-Za-z0-9_-]{30,}/g, `$1${HIDDEN}`],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, HIDDEN],
  [/\bAIza[A-Za-z0-9_-]{30,}/g, HIDDEN],
  [/\b(?:sk|pk|ghp|gho|ghs|xox[abprs]|AKIA)[-_]?[A-Za-z0-9_-]{16,}\b/g, HIDDEN],
]

const BASIC_ANY = /\bBasic\s+([A-Za-z0-9._~+/=-]+)/gi
const hiddenBasic = (everything: string, value: string) =>
  value.length >= 8 || basicCredential(value) ? `Basic ${HIDDEN}` : everything

export function redact(text: string): string {
  let output = text.replace(BASIC_ANY, hiddenBasic)
  for (const [defaultValue, swap] of PATTERNS) output = output.replace(defaultValue, swap)
  return output
}

const looksLikeToken = (snippet: string) =>
  snippet.length >= 20 && /[a-z]/i.test(snippet) && /\d/.test(snippet)

export function urlWithoutSecret(url: string): string {
  try {
    const u = new URL(url)
    u.username = ''
    u.password = ''
    const path = u.pathname
      .split('/')
      .map((snippet) => (looksLikeToken(snippet) ? HIDDEN : snippet))
      .join('/')
    const base = redact(`${u.origin}${path}`)
    const names = [...u.searchParams.keys()]
    if (!names.length) return base
    return `${base}?${names.map((n) => `${redact(encodeURIComponent(n))}=${HIDDEN}`).join('&')}`
  } catch {
    return redact(url)
  }
}

const SIMPLE_NAME = /^[A-Za-z0-9_.-]+$/
const SENSITIVE_PART = /token|key|secret|segredo|senha|password|passwd|auth|bearer|credential/i
const sensitiveName = (name: string) => SIMPLE_NAME.test(name) && SENSITIVE_PART.test(name)

export function argsWithoutSecret(args: readonly string[]): string[] {
  const output: string[] = []
  let nextHidden = false
  for (const arg of args) {
    if (nextHidden) {
      output.push(HIDDEN)
      nextHidden = false
      continue
    }
    const strokes = arg.startsWith('--') ? 2 : arg.startsWith('-') ? 1 : 0
    const rest = arg.slice(strokes)
    const equal = rest.indexOf('=')
    if (strokes && equal < 0 && sensitiveName(rest)) {
      output.push(arg)
      nextHidden = true
      continue
    }
    const name = equal > 0 ? rest.slice(0, equal) : ''
    if (name && equal < rest.length - 1 && sensitiveName(name)) {
      output.push(`${arg.slice(0, strokes)}${name}=${HIDDEN}`)
      continue
    }
    output.push(redact(arg))
  }
  return output
}

export function describeError(error: unknown): string {
  if (error instanceof Error) return redact(error.stack ?? `${error.name}: ${error.message}`)
  if (typeof error === 'string') return redact(error)
  try {
    return redact(JSON.stringify(error) ?? String(error))
  } catch {
    return redact(String(error))
  }
}

const SECRET_NAME = /token|key|secret|segredo|senha|password|passwd|credential/i
const LOOKS_LIKE_WEB_URL = /^https?:\/\//i

export function configWithoutSecret(
  values: Record<string, unknown>,
): Record<string, string | number | boolean | null> {
  const output: Record<string, string | number | boolean | null> = {}
  for (const [name, value] of Object.entries(values)) {
    if (value === undefined || value === null || value === '') output[name] = null
    else if (SECRET_NAME.test(name)) output[name] = '[definido]'
    else if (typeof value === 'number' || typeof value === 'boolean') output[name] = value
    else {
      const text = String(value)
      output[name] = LOOKS_LIKE_WEB_URL.test(text) ? urlWithoutSecret(text) : redact(text)
    }
  }
  return output
}
