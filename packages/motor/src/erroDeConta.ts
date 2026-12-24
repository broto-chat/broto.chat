import {
  type CodigoErroDaConta,
  descreveErro,
  type ErroContaIa,
  ehCodigoErroConta,
  type Idioma,
  redige,
} from '@broto/tipos'
import { tradutorRaiz } from './catalogos/raiz'
import { quandoNoIdioma } from './motor/comum'

export type CodigoErroConta = CodigoErroDaConta | 'pedido_grande_demais' | 'contexto_estourado'

export class ErroDeConta extends Error {
  readonly codigo: CodigoErroConta
  readonly provedor: string
  readonly voltaEm?: number
  readonly bruto!: string

  constructor(codigo: CodigoErroConta, provedor: string, bruto: string, voltaEm?: number) {
    super(mensagemDoErro(codigo, provedor, voltaEm))
    this.name = 'ErroDeConta'
    this.codigo = codigo
    this.provedor = provedor
    if (voltaEm !== undefined) this.voltaEm = voltaEm
    Object.defineProperty(this, 'bruto', { value: bruto, enumerable: false })
  }
}

export function erroContaDaExecucao(erro: unknown): ErroContaIa | null {
  if (!(erro instanceof ErroDeConta) || !ehCodigoErroConta(erro.codigo)) return null
  const { codigo, provedor: conta, voltaEm } = erro
  return { codigo, conta, ...(voltaEm ? { voltaEm } : {}) }
}

function quandoDaVolta(ms: number, fuso: string | undefined, idioma?: Idioma): string {
  try {
    return quandoNoIdioma(ms, fuso ?? 'UTC', idioma)
  } catch {
    return ''
  }
}

export function mensagemDoErro(
  codigo: CodigoErroConta,
  provedor: string,
  voltaEm?: number,
  fuso?: string,
  idioma?: Idioma,
): string {
  const { t } = tradutorRaiz(idioma)
  switch (codigo) {
    case 'sem_conta':
      return t('conta.semConta', { provedor })
    case 'conta_desconectada':
      return t('conta.desconectada', { provedor })
    case 'login_expirado':
      return t('conta.loginExpirado', { provedor })
    case 'credito_esgotado':
      return t('conta.creditoEsgotado', { provedor })
    case 'limite_esgotado': {
      const h = voltaEm ? quandoDaVolta(voltaEm, fuso, idioma) : ''
      return h ? t('conta.limiteVolta', { provedor, quando: h }) : t('conta.limiteEspere', { provedor })
    }
    case 'pedido_grande_demais':
      return t('conta.pedidoGrande', { provedor })
    case 'contexto_estourado':
      return t('conta.contextoEstourado', { provedor })
    default:
      return t('conta.falha', { provedor })
  }
}

const CREDITO =
  /credit balance|insufficient[ _]?(?:quota|funds|credits?)|out of credits?|payment required|exceeded your current quota|sem crédito/i
const LOGIN_EXPIRADO =
  /token (?:has )?expired|session (?:has )?expired|login (?:has )?expired|expired.*(?:login|token|session)/i
const DESCONECTADO =
  /not logged in|please run \/?login|(?:claude|codex) (?:\/)?login|invalid api key|invalid x-api-key|incorrect api key|authentication[_ ]error|unauthori[sz]ed|\b401\b|oauth.*(?:revoked|invalid)|no credentials|logged out/i
const GRANDE_DEMAIS =
  /prompt is too long|context(?:[ _]length|[ _]window) (?:exceeded|is too long)|maximum context length|too many (?:input )?tokens/i
const CONTEXTO_ESTOURADO = /autocompact(?:[ _]is)?[ _]thrashing|rapid_refill_breaker/i
const LIMITE =
  /usage[ _]limit|limit[ _]reached|rate[ _-]?limit|too many requests|\b429\b|hit your (?:\w+ )?limit|(?:weekly|daily|session) limit|quota exceeded/i

function voltaEmDe(texto: string, agora = Date.now()): number | undefined {
  const m =
    /limit reached\s*[|∙·]\s*(\d{10})\b/i.exec(texto) ?? /resets?_?at"?\s*[:=]\s*"?(\d{10})\b/i.exec(texto)
  if (m) {
    const ms = Number(m[1]) * 1000
    return Number.isFinite(ms) && ms > agora ? ms : undefined
  }
  return voltaPorExtenso(texto, agora)
}

const MESES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function desvioDoFusoEmMs(fuso: string, instante: number): number {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: fuso,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
      .formatToParts(new Date(instante))
      .map((p) => [p.type, p.value]),
  )
  const comoUtc = Date.UTC(
    Number(partes.year),
    Number(partes.month) - 1,
    Number(partes.day),
    Number(partes.hour),
    Number(partes.minute),
    Number(partes.second),
  )
  return comoUtc - instante
}

export function voltaPorExtenso(texto: string, agora = Date.now()): number | undefined {
  const m =
    /resets?\s+(?:(\w{3})\w*\s+(\d{1,2})\s+at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*\(([\w/+-]+)\)/i.exec(
      texto,
    )
  if (!m) return undefined
  const [, mes, dia, h, min, ampm, fuso] = m
  let hora = Number(h)
  if (ampm?.toLowerCase() === 'pm' && hora < 12) hora += 12
  if (ampm?.toLowerCase() === 'am' && hora === 12) hora = 0
  try {
    const hoje = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', { timeZone: fuso, year: 'numeric', month: 'numeric', day: 'numeric' })
        .formatToParts(new Date(agora))
        .map((p) => [p.type, p.value]),
    )
    let ano = Number(hoje.year)
    const mesIdx = mes ? MESES.indexOf(mes.toLowerCase()) : Number(hoje.month) - 1
    if (mesIdx < 0) return undefined
    const diaN = dia ? Number(dia) : Number(hoje.day)
    if (mes && mesIdx < Number(hoje.month) - 1) ano += 1
    const local = Date.UTC(ano, mesIdx, diaN, hora, Number(min ?? 0))
    let ms = local - desvioDoFusoEmMs(fuso as string, local)
    if (!mes && ms <= agora) ms += 86_400_000
    return ms > agora ? ms : undefined
  } catch {
    return undefined
  }
}

function textoUtilDaSaidaDoCli(saida: string, erro: string): { texto: string; status?: number } {
  let status: number | undefined
  const partes: string[] = [erro]
  try {
    const d = JSON.parse(saida) as {
      result?: unknown
      error?: unknown
      api_error?: unknown
      api_error_status?: unknown
      errors?: unknown
    }
    if (typeof d.result === 'string') partes.push(d.result)
    if (Array.isArray(d.errors))
      for (const x of d.errors) {
        if (typeof x === 'string') partes.push(x)
        else if (x && typeof (x as { message?: unknown }).message === 'string')
          partes.push((x as { message: string }).message)
      }
    if (typeof d.api_error === 'string') partes.push(d.api_error)
    if (typeof d.error === 'string') partes.push(d.error)
    if (typeof d.api_error_status === 'number') status = d.api_error_status
  } catch {
    partes.push(saida)
  }
  return { texto: partes.join('\n'), ...(status !== undefined ? { status } : {}) }
}

export function classificaTexto(
  provedor: string,
  texto: string,
  status?: number,
  bruto = texto,
): ErroDeConta {
  const volta = voltaEmDe(texto)
  let codigo: CodigoErroConta = 'falha_do_provedor'
  if (GRANDE_DEMAIS.test(texto)) codigo = 'pedido_grande_demais'
  else if (CONTEXTO_ESTOURADO.test(texto)) codigo = 'contexto_estourado'
  else if (status === 402 || CREDITO.test(texto)) codigo = 'credito_esgotado'
  else if (LOGIN_EXPIRADO.test(texto)) codigo = 'login_expirado'
  else if (status === 401 || DESCONECTADO.test(texto)) codigo = 'conta_desconectada'
  else if (status === 429 || (LIMITE.test(texto) && !(status && status >= 500))) codigo = 'limite_esgotado'
  return new ErroDeConta(codigo, provedor, bruto, volta)
}

export function classificaSaidaDeCli(
  provedor: string,
  codigo: number,
  saida: string,
  erro: string,
): ErroDeConta {
  const { texto, status } = textoUtilDaSaidaDoCli(saida, erro)
  return classificaTexto(
    provedor,
    texto,
    status,
    `${provedor} exited with ${codigo}: ${texto.trim().slice(0, 1000)}\n${saida.slice(0, 2000)} ${erro.slice(0, 2000)}`,
  )
}

export function classificaHttp(provedor: string, status: number, corpo: string): ErroDeConta | null {
  const e = classificaTexto(
    provedor,
    corpo,
    status,
    `${provedor} respondeu ${status}: ${corpo.slice(0, 2000)}`,
  )
  return e.codigo === 'falha_do_provedor' || e.codigo === 'limite_esgotado' ? null : e
}

export function logaBruto(erro: unknown): void {
  if (erro instanceof ErroDeConta) console.error('[motor] provedor', erro.codigo, redige(erro.bruto))
  else console.error('[motor] erro', descreveErro(erro))
}
