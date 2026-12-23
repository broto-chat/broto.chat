import { credencialDoBasic } from './mascaraSegredos'

const OCULTO = '[oculto]'

const PADROES: [RegExp, string][] = [
  [/(?<![a-z0-9+.-])([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi, `$1${OCULTO}@`],
  [/\b(Bearer)\s+[A-Za-z0-9._~+/=-]{8,}/gi, `$1 ${OCULTO}`],
  [
    /((?:api[_-]?key|token|secret|segredo|senha|password|passwd|authorization|cookie)["']?\s*[:=]\s*["']?(?:(?:Basic|Bearer)\s+)?)[^\s"',;}]+/gi,
    `$1${OCULTO}`,
  ],
  [/brt_[A-Za-z0-9_-]+/g, OCULTO],
  [/\bbm_[A-Za-z0-9_-]+/g, OCULTO],
  [/(?<![A-Za-z0-9])(bot)?\d{6,12}:[A-Za-z0-9_-]{30,}/g, `$1${OCULTO}`],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}/g, OCULTO],
  [/\bAIza[A-Za-z0-9_-]{30,}/g, OCULTO],
  [/\b(?:sk|pk|ghp|gho|ghs|xox[abprs]|AKIA)[-_]?[A-Za-z0-9_-]{16,}\b/g, OCULTO],
]

const BASIC_QUALQUER = /\bBasic\s+([A-Za-z0-9._~+/=-]+)/gi
const basicOculto = (tudo: string, valor: string) =>
  valor.length >= 8 || credencialDoBasic(valor) ? `Basic ${OCULTO}` : tudo

export function redige(texto: string): string {
  let saida = texto.replace(BASIC_QUALQUER, basicOculto)
  for (const [padrao, troca] of PADROES) saida = saida.replace(padrao, troca)
  return saida
}

const pareceToken = (trecho: string) => trecho.length >= 20 && /[a-z]/i.test(trecho) && /\d/.test(trecho)

export function urlSemSegredo(url: string): string {
  try {
    const u = new URL(url)
    u.username = ''
    u.password = ''
    const caminho = u.pathname
      .split('/')
      .map((trecho) => (pareceToken(trecho) ? OCULTO : trecho))
      .join('/')
    const base = redige(`${u.origin}${caminho}`)
    const nomes = [...u.searchParams.keys()]
    if (!nomes.length) return base
    return `${base}?${nomes.map((n) => `${redige(encodeURIComponent(n))}=${OCULTO}`).join('&')}`
  } catch {
    return redige(url)
  }
}

const NOME_SIMPLES = /^[A-Za-z0-9_.-]+$/
const PARTE_SENSIVEL = /token|key|secret|segredo|senha|password|passwd|auth|bearer|credential/i
const nomeSensivel = (nome: string) => NOME_SIMPLES.test(nome) && PARTE_SENSIVEL.test(nome)

export function argsSemSegredo(args: readonly string[]): string[] {
  const saida: string[] = []
  let proximoOculto = false
  for (const arg of args) {
    if (proximoOculto) {
      saida.push(OCULTO)
      proximoOculto = false
      continue
    }
    const tracos = arg.startsWith('--') ? 2 : arg.startsWith('-') ? 1 : 0
    const resto = arg.slice(tracos)
    const igual = resto.indexOf('=')
    if (tracos && igual < 0 && nomeSensivel(resto)) {
      saida.push(arg)
      proximoOculto = true
      continue
    }
    const nome = igual > 0 ? resto.slice(0, igual) : ''
    if (nome && igual < resto.length - 1 && nomeSensivel(nome)) {
      saida.push(`${arg.slice(0, tracos)}${nome}=${OCULTO}`)
      continue
    }
    saida.push(redige(arg))
  }
  return saida
}

export function descreveErro(erro: unknown): string {
  if (erro instanceof Error) return redige(erro.stack ?? `${erro.name}: ${erro.message}`)
  if (typeof erro === 'string') return redige(erro)
  try {
    return redige(JSON.stringify(erro) ?? String(erro))
  } catch {
    return redige(String(erro))
  }
}

const NOME_DE_SEGREDO = /token|key|secret|segredo|senha|password|passwd|credential/i
const PARECE_URL_WEB = /^https?:\/\//i

export function configSemSegredo(
  valores: Record<string, unknown>,
): Record<string, string | number | boolean | null> {
  const saida: Record<string, string | number | boolean | null> = {}
  for (const [nome, valor] of Object.entries(valores)) {
    if (valor === undefined || valor === null || valor === '') saida[nome] = null
    else if (NOME_DE_SEGREDO.test(nome)) saida[nome] = '[definido]'
    else if (typeof valor === 'number' || typeof valor === 'boolean') saida[nome] = valor
    else {
      const texto = String(valor)
      saida[nome] = PARECE_URL_WEB.test(texto) ? urlSemSegredo(texto) : redige(texto)
    }
  }
  return saida
}
