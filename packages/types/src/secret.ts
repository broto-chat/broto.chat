const PREFIXES = [
  /\bsk-ant-[A-Za-z0-9_-]{8,}/,
  /\bsk-[A-Za-z0-9_-]{16,}/,
  /\bgh[pousr]_[A-Za-z0-9]{16,}/,
  /\bgithub_pat_[A-Za-z0-9_]{16,}/,
  /\bxox[abprs]-[A-Za-z0-9-]{8,}/,
  /\bAKIA[0-9A-Z]{12,}/,
  /\bAIza[0-9A-Za-z_-]{20,}/,
]

const HEADER = /\b(authorization\s*:|bearer\s+[A-Za-z0-9._~+/=-]{8,})/i
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----/
const JWT = /\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}/
const LABEL = /\b(senha|password|passwd|token|chave|secret|api[ _-]?key)\s*[:=]\s*\S+/i
const PHRASE = /\b(minha senha|a senha|my password|the password)\s+(é|e|eh|is)\s+\S+/i
const LONG_WORD = /[A-Za-z0-9_+/=-]{32,}/g
const PRODUCT_ID = /^(ag|ok|ex)_/

function luhn(digits: string): boolean {
  let sum = 0
  let fold = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48
    if (fold) {
      d *= 2
      if (d > 9) d -= 9
    }
    sum += d
    fold = !fold
  }
  return sum % 10 === 0
}

function hasCard(text: string): boolean {
  for (const m of text.matchAll(/\d[\d -]{11,}\d/g)) {
    const d = m[0].replace(/[ -]/g, '')
    if (d.length >= 13 && d.length <= 19 && luhn(d)) return true
  }
  return false
}

function hasKeyWord(text: string): boolean {
  for (const m of text.matchAll(LONG_WORD)) {
    const p = m[0]
    if (PRODUCT_ID.test(p)) continue
    const classes =
      Number(/[A-Z]/.test(p)) + Number(/[a-z]/.test(p)) + Number(/\d/.test(p)) + Number(/[_+/=-]/.test(p))
    if (classes >= 3) return true
  }
  return false
}

export function looksLikeSecret(text: string): boolean {
  if (PREFIXES.some((r) => r.test(text))) return true
  if (HEADER.test(text) || PRIVATE_KEY.test(text) || JWT.test(text)) return true
  if (LABEL.test(text) || PHRASE.test(text)) return true
  return hasCard(text) || hasKeyWord(text)
}
