const PREFIXOS = [
  /\bsk-ant-[A-Za-z0-9_-]{8,}/,
  /\bsk-[A-Za-z0-9_-]{16,}/,
  /\bgh[pousr]_[A-Za-z0-9]{16,}/,
  /\bgithub_pat_[A-Za-z0-9_]{16,}/,
  /\bxox[abprs]-[A-Za-z0-9-]{8,}/,
  /\bAKIA[0-9A-Z]{12,}/,
  /\bAIza[0-9A-Za-z_-]{20,}/,
]

const CABECALHO = /\b(authorization\s*:|bearer\s+[A-Za-z0-9._~+/=-]{8,})/i
const CHAVE_PRIVADA = /-----BEGIN [A-Z ]*PRIVATE KEY-----/
const JWT = /\beyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}/
const ROTULO = /\b(senha|password|passwd|token|chave|secret|api[ _-]?key)\s*[:=]\s*\S+/i
const FRASE = /\b(minha senha|a senha|my password|the password)\s+(é|e|eh|is)\s+\S+/i
const PALAVRA_LONGA = /[A-Za-z0-9_+/=-]{32,}/g
const ID_DO_PRODUTO = /^(ag|ok|ex)_/

function luhn(digitos: string): boolean {
  let soma = 0
  let dobra = false
  for (let i = digitos.length - 1; i >= 0; i--) {
    let d = digitos.charCodeAt(i) - 48
    if (dobra) {
      d *= 2
      if (d > 9) d -= 9
    }
    soma += d
    dobra = !dobra
  }
  return soma % 10 === 0
}

function temCartao(texto: string): boolean {
  for (const m of texto.matchAll(/\d[\d -]{11,}\d/g)) {
    const d = m[0].replace(/[ -]/g, '')
    if (d.length >= 13 && d.length <= 19 && luhn(d)) return true
  }
  return false
}

function temPalavraDeChave(texto: string): boolean {
  for (const m of texto.matchAll(PALAVRA_LONGA)) {
    const p = m[0]
    if (ID_DO_PRODUTO.test(p)) continue
    const classes =
      Number(/[A-Z]/.test(p)) + Number(/[a-z]/.test(p)) + Number(/\d/.test(p)) + Number(/[_+/=-]/.test(p))
    if (classes >= 3) return true
  }
  return false
}

export function pareceSegredo(texto: string): boolean {
  if (PREFIXOS.some((r) => r.test(texto))) return true
  if (CABECALHO.test(texto) || CHAVE_PRIVADA.test(texto) || JWT.test(texto)) return true
  if (ROTULO.test(texto) || FRASE.test(texto)) return true
  return temCartao(texto) || temPalavraDeChave(texto)
}
