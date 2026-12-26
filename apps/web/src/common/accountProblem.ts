import { screenLocale } from '@broto/types'
import { type Key, t } from './i18n'

export type ProblemButton = { label: string; page: 'ia' | 'apps' }

export interface Failure {
  codigo?: string | undefined
  provedor?: string | undefined
  voltaEm?: number | undefined
  waiting?: boolean | undefined
  texto: string
}

export interface Viewer {
  agent?: string | undefined
  accounts: boolean
  apps: boolean
}

export interface AccountProblem {
  title: string
  support: string
  button: ProblemButton | null
}

const CODES = {
  sem_conta: 'noAccount',
  conta_desconectada: 'disconnected',
  login_expirado: 'expired',
  credito_esgotado: 'credit',
  limite_esgotado: 'limit',
  falha_do_provedor: 'provider',
  pedido_grande_demais: 'tooLarge',
  contexto_estourado: 'overflow',
  reply_cut: 'cut',
} as const

type Code = keyof typeof CODES

const BUTTONS: Partial<Record<Code, [label: Key, page: ProblemButton['page']]>> = {
  sem_conta: ['ui.error.connectAi', 'ia'],
  conta_desconectada: ['ui.error.reconnect', 'ia'],
  login_expirado: ['ui.error.reconnect', 'ia'],
  credito_esgotado: ['ui.error.seeAi', 'ia'],
  limite_esgotado: ['ui.error.seeAi', 'ia'],
  pedido_grande_demais: ['ui.error.seeApps', 'apps'],
}

const BY_PROVIDER: Code[] = ['falha_do_provedor', 'pedido_grande_demais', 'contexto_estourado']

const isCode = (code: string | undefined): code is Code => !!code && code in CODES

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export function backWhen(ms: number, now = Date.now()): string {
  const day = (t: number) => new Date(t).setHours(0, 0, 0, 0)
  const days = Math.round((day(ms) - day(now)) / 86_400_000)
  const at = new Date(ms)
  const time = at.toLocaleTimeString(screenLocale(), { hour: '2-digit', minute: '2-digit' })
  if (days === 0) return t('ui.error.today', { time })
  if (days === 1) return t('ui.error.tomorrow', { time })
  const date = at.toLocaleDateString(screenLocale(), { day: '2-digit', month: '2-digit' })
  return t('ui.error.date', { date, time })
}

export function readableLine(text: string): string {
  for (const raw of text.split('\n')) {
    const line = (raw.split(/[{[]/)[0] ?? '').replace(/[\s:,-]+$/, '').trim()
    if (!/\p{L}{2}/u.test(line) || line.startsWith('```')) continue
    return line.length > 120 ? `${line.slice(0, 119)}…` : line
  }
  return ''
}

function supportOf(failure: Failure, code: Code, agent: string): string {
  const when = failure.voltaEm ? backWhen(failure.voltaEm) : ''
  if (failure.waiting && code === 'limite_esgotado' && when)
    return capitalized(t('ui.error.waiting.limit', { agent, when }))
  if (failure.waiting && (code === 'conta_desconectada' || code === 'login_expirado'))
    return capitalized(t('ui.error.waiting.retry', { agent }))
  if (code === 'limite_esgotado')
    return when ? t('ui.error.limit.support', { when }) : t('ui.error.limit.later')
  return t(`ui.error.${CODES[code]}.support`, { agent })
}

export function accountProblem(failure: Failure, viewer: Viewer): AccountProblem {
  const code = failure.codigo
  if (!isCode(code))
    return { title: t('ui.error.unknown.title'), support: readableLine(failure.texto), button: null }
  const agent = viewer.agent ?? t('ui.error.anyAgent')
  const anonymous = BY_PROVIDER.includes(code) ? 'ui.error.anyProvider' : 'ui.error.anyAccount'
  const account = failure.provedor ?? t(anonymous)
  const title = capitalized(t(`ui.error.${CODES[code]}.title`, { account }))
  const support = supportOf(failure, code, agent)
  const button = BUTTONS[code]
  if (!button) return { title, support, button: null }
  const [label, page] = button
  if (page === 'ia' ? viewer.accounts : viewer.apps)
    return { title, support, button: { label: t(label), page } }
  const ask = t(page === 'ia' ? 'ui.error.askAccounts' : 'ui.error.askApps')
  return { title, support: failure.waiting ? `${support} ${ask}` : ask, button: null }
}
