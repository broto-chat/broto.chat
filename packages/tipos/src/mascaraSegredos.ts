const TROCA = '••••'
const MINIMO = 4
const MINIMO_TRECHO = 12

const binario = (bytes: Uint8Array) => {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return s
}
const base64 = (bytes: Uint8Array) => btoa(binario(bytes))
const deUrl = (b: string) => b.replace(/\+/g, '-').replace(/\//g, '_')
const semPreenchimento = (b: string) => b.replace(/=+$/, '')

function trechosAlinhados(bytes: Uint8Array): string[] {
  const trechos: string[] = []
  for (let desvio = 0; desvio < 3; desvio++) {
    const fim = desvio + Math.floor((bytes.length - desvio) / 3) * 3
    if (fim <= desvio) continue
    const trecho = base64(bytes.subarray(desvio, fim))
    if (trecho.length >= MINIMO_TRECHO) trechos.push(trecho)
  }
  return trechos
}

export function credencialDoBasic(codificado: string): string | null {
  if (codificado.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(codificado)) return null
  try {
    const claro = new TextDecoder('utf-8', { fatal: true }).decode(
      Uint8Array.from(atob(codificado), (c) => c.charCodeAt(0)),
    )
    return claro.includes(':') ? claro : null
  } catch {
    return null
  }
}

export const BASIC = /\b(Basic\s+)([A-Za-z0-9+/]+={0,2})/gi

export function formasDoValor(valor: string): string[] {
  const formas = new Set<string>([valor])
  formas.add(JSON.stringify(valor).slice(1, -1))
  const url = encodeURIComponent(valor)
  const estrito = url.replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)
  const formulario = new URLSearchParams([['v', valor]]).toString().slice(2)
  for (const u of [url, estrito, formulario]) {
    for (const caixa of [u, u.replace(/%[0-9A-F]{2}/g, (c) => c.toLowerCase())]) {
      formas.add(caixa)
      formas.add(caixa.replace(/%20/g, '+'))
      formas.add(caixa.replace(/\+/g, '%20'))
    }
  }
  const bytes = new TextEncoder().encode(valor)
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
  formas.add(hex)
  formas.add(hex.toUpperCase())
  const inteiro = base64(bytes)
  for (const b of [inteiro, semPreenchimento(inteiro), ...trechosAlinhados(bytes)]) {
    formas.add(b)
    formas.add(deUrl(b))
  }
  return [...formas]
}

export function mascaraValores(valores: readonly string[], minimo = MINIMO): (texto: string) => string {
  const crus = valores.filter((v) => v.length >= minimo)
  const formas = [...new Set(crus.flatMap((v) => formasDoValor(v)))]
    .filter((f) => f.length >= minimo)
    .sort((a, b) => b.length - a.length)
  if (!formas.length) return (t) => t
  const basicComValor = (tudo: string, prefixo: string, codificado: string) => {
    const claro = credencialDoBasic(codificado)
    return claro && crus.some((v) => claro.includes(v)) ? `${prefixo}${TROCA}` : tudo
  }
  return (texto) => {
    let r = texto.replace(BASIC, basicComValor)
    for (const f of formas) if (r.includes(f)) r = r.split(f).join(TROCA)
    return r
  }
}
