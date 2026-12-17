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

export function formasDoValor(valor: string): string[] {
  const formas = new Set<string>([valor])
  formas.add(JSON.stringify(valor).slice(1, -1))
  formas.add(encodeURIComponent(valor))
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
  const formas = [...new Set(valores.filter((v) => v.length >= minimo).flatMap((v) => formasDoValor(v)))]
    .filter((f) => f.length >= minimo)
    .sort((a, b) => b.length - a.length)
  if (!formas.length) return (t) => t
  return (texto) => {
    let r = texto
    for (const f of formas) if (r.includes(f)) r = r.split(f).join(TROCA)
    return r
  }
}
