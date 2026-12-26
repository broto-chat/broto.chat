import { describeError, redact, type WorkspaceLanguage } from '@broto/types'
import { rootTranslator } from './catalogs/root'
import { type EngineLog, languageWhen } from './engine/common'

export type AccountErrorCode =
  | 'sem_conta'
  | 'conta_desconectada'
  | 'login_expirado'
  | 'credito_esgotado'
  | 'limite_esgotado'
  | 'falha_do_provedor'
  | 'pedido_grande_demais'
  | 'contexto_estourado'

type RawText = (mask: (text: string) => string) => string

const PROVIDER_DETAIL_LIMIT = 300
const PROVIDER_HEAD_LIMIT = 2000

export class ProviderError extends Error {
  readonly #origin: string
  readonly #body: string

  constructor(origin: string, body: string, mask: (text: string) => string = (text) => text) {
    super(`${origin}: ${redact(mask(body)).slice(0, PROVIDER_DETAIL_LIMIT)}`)
    this.#origin = origin
    this.#body = body
  }

  masked(mask: (text: string) => string): ProviderError {
    return new ProviderError(this.#origin, this.#body, mask)
  }
}

export class AccountError extends Error {
  readonly codigo: AccountErrorCode
  readonly provedor: string
  readonly voltaEm?: number
  readonly bruto!: string
  private readonly compose!: RawText

  constructor(code: AccountErrorCode, provider: string, raw: string | RawText, rollbackIn?: number) {
    super(errorMessage(code, provider, rollbackIn))
    this.name = 'ErroDeConta'
    this.codigo = code
    this.provedor = provider
    if (rollbackIn !== undefined) this.voltaEm = rollbackIn
    const compose: RawText = typeof raw === 'string' ? (mask) => mask(raw) : raw
    Object.defineProperty(this, 'compose', { value: compose, enumerable: false })
    Object.defineProperty(this, 'bruto', { value: compose((text) => text), enumerable: false })
  }

  masked(mask: (text: string) => string): AccountError {
    const text = this.compose(mask)
    return new AccountError(this.codigo, this.provedor, () => text, this.voltaEm)
  }

  returningAt(rollbackIn: number | undefined): AccountError {
    return new AccountError(this.codigo, this.provedor, this.compose, rollbackIn)
  }
}

function rollbackWhen(ms: number, timezone: string | undefined, language?: WorkspaceLanguage): string {
  try {
    return languageWhen(ms, timezone ?? 'UTC', language)
  } catch {
    return ''
  }
}

export function errorMessage(
  code: AccountErrorCode,
  provider: string,
  rollbackIn?: number,
  timezone?: string,
  language?: WorkspaceLanguage,
): string {
  const { t } = rootTranslator(language)
  switch (code) {
    case 'sem_conta':
      return t('conta.semConta', { provedor: provider })
    case 'conta_desconectada':
      return t('conta.desconectada', { provedor: provider })
    case 'login_expirado':
      return t('conta.loginExpirado', { provedor: provider })
    case 'credito_esgotado':
      return t('conta.creditoEsgotado', { provedor: provider })
    case 'limite_esgotado': {
      const h = rollbackIn ? rollbackWhen(rollbackIn, timezone, language) : ''
      return h
        ? t('conta.limiteVolta', { provedor: provider, quando: h })
        : t('conta.limiteEspere', { provedor: provider })
    }
    case 'pedido_grande_demais':
      return t('conta.pedidoGrande', { provedor: provider })
    case 'contexto_estourado':
      return t('conta.contextoEstourado', { provedor: provider })
    default:
      return t('conta.falha', { provedor: provider })
  }
}

const CREDIT =
  /credit balance|insufficient[ _]?(?:quota|funds|credits?)|out of credits?|payment required|exceeded your current quota|sem crédito/i
const EXPIRED_LOGIN =
  /token (?:has )?expired|session (?:has )?expired|login (?:has )?expired|expired.*(?:login|token|session)/i
const DISCONNECTED =
  /not logged in|please run \/?login|(?:claude|codex) (?:\/)?login|invalid api key|invalid x-api-key|incorrect api key|authentication[_ ]error|unauthori[sz]ed|\b401\b|oauth.*(?:revoked|invalid)|no credentials|logged out/i
const LARGE_DEMAIS =
  /prompt is too long|context(?:[ _]length|[ _]window) (?:exceeded|is too long)|maximum context length|too many (?:input )?tokens/i
const OVERFLOWED_CONTEXT = /autocompact(?:[ _]is)?[ _]thrashing|rapid_refill_breaker/i
const LIMIT =
  /usage[ _]limit|limit[ _]reached|rate[ _-]?limit|too many requests|\b429\b|hit your (?:\w+ )?limit|(?:weekly|daily|session) limit|quota exceeded/i

function rollbackOf(text: string, now = Date.now()): number | undefined {
  const m =
    /limit reached\s*[|∙·]\s*(\d{10})\b/i.exec(text) ?? /resets?_?at"?\s*[:=]\s*"?(\d{10})\b/i.exec(text)
  if (m) {
    const ms = Number(m[1]) * 1000
    return Number.isFinite(ms) && ms > now ? ms : undefined
  }
  return rollbackByLong(text, now)
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

function timezoneDetourInMs(timezone: string, instant: number): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
      .formatToParts(new Date(instant))
      .map((p) => [p.type, p.value]),
  )
  const utcAs = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  )
  return utcAs - instant
}

export function rollbackByLong(text: string, now = Date.now()): number | undefined {
  const m =
    /resets?\s+(?:(\w{3})\w*\s+(\d{1,2})\s+at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*\(([\w/+-]+)\)/i.exec(
      text,
    )
  if (!m) return undefined
  const [, month, day, h, min, ampm, timezone] = m
  let hour = Number(h)
  if (ampm?.toLowerCase() === 'pm' && hour < 12) hour += 12
  if (ampm?.toLowerCase() === 'am' && hour === 12) hour = 0
  try {
    const today = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
      })
        .formatToParts(new Date(now))
        .map((p) => [p.type, p.value]),
    )
    let year = Number(today.year)
    const idxMonth = month ? MONTHS.indexOf(month.toLowerCase()) : Number(today.month) - 1
    if (idxMonth < 0) return undefined
    const nDay = day ? Number(day) : Number(today.day)
    if (month && idxMonth < Number(today.month) - 1) year += 1
    const local = Date.UTC(year, idxMonth, nDay, hour, Number(min ?? 0))
    let ms = local - timezoneDetourInMs(timezone as string, local)
    if (!month && ms <= now) ms += 86_400_000
    return ms > now ? ms : undefined
  } catch {
    return undefined
  }
}

function cliOutputUsefulText(output: string, error: string): { texto: string; status?: number } {
  let status: number | undefined
  const parts: string[] = [error]
  try {
    const d = JSON.parse(output) as {
      result?: unknown
      error?: unknown
      api_error?: unknown
      api_error_status?: unknown
      errors?: unknown
    }
    if (typeof d.result === 'string') parts.push(d.result)
    if (Array.isArray(d.errors))
      for (const x of d.errors) {
        if (typeof x === 'string') parts.push(x)
        else if (x && typeof (x as { message?: unknown }).message === 'string')
          parts.push((x as { message: string }).message)
      }
    if (typeof d.api_error === 'string') parts.push(d.api_error)
    if (typeof d.error === 'string') parts.push(d.error)
    if (typeof d.api_error_status === 'number') status = d.api_error_status
  } catch {
    parts.push(output)
  }
  return { texto: parts.join('\n'), ...(status !== undefined ? { status } : {}) }
}

export function classifyText(
  provider: string,
  text: string,
  status?: number,
  raw: string | RawText = text,
): AccountError {
  const rollback = rollbackOf(text)
  let code: AccountErrorCode = 'falha_do_provedor'
  if (LARGE_DEMAIS.test(text)) code = 'pedido_grande_demais'
  else if (OVERFLOWED_CONTEXT.test(text)) code = 'contexto_estourado'
  else if (status === 402 || CREDIT.test(text)) code = 'credito_esgotado'
  else if (EXPIRED_LOGIN.test(text)) code = 'login_expirado'
  else if (status === 401 || DISCONNECTED.test(text)) code = 'conta_desconectada'
  else if (status === 429 || (LIMIT.test(text) && !(status && status >= 500))) code = 'limite_esgotado'
  return new AccountError(code, provider, raw, rollback)
}

export function classifyCliOutput(
  provider: string,
  code: number,
  output: string,
  error: string,
): AccountError {
  const { texto, status } = cliOutputUsefulText(output, error)
  return classifyText(
    provider,
    texto,
    status,
    (mask) =>
      `${provider} exited with ${code}: ${mask(texto).trim().slice(0, 1000)}\n${mask(output).slice(0, 2000)} ${mask(error).slice(0, 2000)}`,
  )
}

export function classifyHttp(provider: string, status: number, body: string): AccountError | null {
  const e = classifyText(
    provider,
    body.slice(0, PROVIDER_HEAD_LIMIT),
    status,
    (mask) => `${provider} respondeu ${status}: ${mask(body).slice(0, PROVIDER_HEAD_LIMIT)}`,
  )
  return e.codigo === 'falha_do_provedor' || e.codigo === 'limite_esgotado' ? null : e
}

export function logRaw(
  log: Pick<EngineLog, 'error'>,
  error: unknown,
  fields: Record<string, unknown> = {},
): void {
  if (error instanceof AccountError)
    log.error('provider refused', { ...fields, codigo: error.codigo, erro: redact(error.bruto) })
  else log.error('error', { ...fields, erro: describeError(error) })
}
