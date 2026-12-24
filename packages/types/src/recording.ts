import { redact } from './safeLog'

export const STEP_TYPES = ['abrir', 'clicar', 'digitar', 'escolher', 'esperar'] as const
export type StepType = (typeof STEP_TYPES)[number]

export interface RecordedStep {
  ordem: number
  tipo: StepType
  alvo: string
  valor?: string
  sensivel: boolean
}

export interface RawStep {
  tipo: StepType
  alvo: string
  valor?: string
  campo?: string
  autocompletar?: string
}

export interface Recording {
  id: string
  workspaceId: string
  pessoaId: string
  titulo: string
  passos: RecordedStep[]
  criadoEm: number
  expiraEm: number
}

export const HIDDEN = '[oculto]'
export const EXPIRE_RECORDING_MS = 24 * 60 * 60 * 1000

const SENSITIVE_TARGET =
  /senha|password|passwd|cvv|cvc|cart[aã]o|card.?number|token|segredo|secret|api.?key|otp|2fa|c[oó]digo de verifica/i
const AUTOCOMPLETE_SENSITIVE = /password|cc-|one-time-code|current-password|new-password/i
const CARD_NUMBER = /\b(?:\d[ -]?){13,19}\b/
const KEY_WITHOUT_KNOWN_NAME = /\b[A-Za-z0-9_-]{32,}\b/
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/
const THAT_STEPS_SEND = /pagar|pagamento|enviar|apagar|excluir|comprar|login|entrar|sign.?in|delete|send|pay/i

const suspiciousValue = (v: string) =>
  redact(v) !== v || CARD_NUMBER.test(v) || KEY_WITHOUT_KNOWN_NAME.test(v) || JWT.test(v)

export function filterSteps(raw: RawStep[]): RecordedStep[] {
  return raw.map((p, i) => {
    const originalTarget = p.alvo
    let sensitive =
      p.campo?.toLowerCase() === 'password' ||
      AUTOCOMPLETE_SENSITIVE.test(p.autocompletar ?? '') ||
      SENSITIVE_TARGET.test(originalTarget)
    let value = p.valor
    if (value !== undefined && (sensitive || suspiciousValue(value))) {
      sensitive = true
      value = HIDDEN
    }
    let target = redact(originalTarget)
    if (target !== originalTarget) sensitive = true
    if (CARD_NUMBER.test(target) || JWT.test(target) || KEY_WITHOUT_KNOWN_NAME.test(target)) {
      target = HIDDEN
      sensitive = true
    }
    if (p.tipo !== 'digitar' && p.tipo !== 'escolher') value = undefined
    if (THAT_STEPS_SEND.test(originalTarget) && p.tipo === 'clicar') sensitive = true
    return {
      ordem: i + 1,
      tipo: p.tipo,
      alvo: target,
      ...(value === undefined ? {} : { valor: value }),
      sensivel: sensitive,
    }
  })
}

export function stepInstruction(steps: RecordedStep[]): string {
  return steps
    .map((p) => {
      const base = `${p.ordem}. ${p.tipo} ${p.alvo}`
      const v = p.valor && !p.sensivel ? `: ${p.valor}` : ''
      const notice = p.sensivel ? ' (sensitive step: asks for an approval card)' : ''
      return `${base}${v}${notice}`
    })
    .join('\n')
}
