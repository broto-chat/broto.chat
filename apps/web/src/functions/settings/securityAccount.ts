import { t } from '../../common/i18n'

export function waitTime(seconds: number) {
  const s = Math.max(1, Math.ceil(seconds))
  if (s < 60) return t('settings.security.wait.seconds', { n: s })
  return t('settings.security.wait.minutes', { n: Math.ceil(s / 60) })
}

export function securityAccountClock(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function waitFromError(x: unknown) {
  const e = (x ?? {}) as LikeError
  return e.status === 429 && e.espera && e.espera > 0 ? e.espera : 0
}

interface LikeError {
  status?: number
  message?: string
  espera?: number
  dados?: Record<string, unknown>
}

export function errorMessage(x: unknown) {
  const e = (x ?? {}) as LikeError
  if (e.status === 429)
    return e.espera
      ? t('settings.security.tooMany.wait', { tempo: waitTime(e.espera) })
      : t('settings.security.tooMany')
  return e.message || t('settings.security.failed')
}

export const requestCode = (x: unknown) =>
  Boolean((x as LikeError | null)?.status === 401 && (x as LikeError).dados?.precisaCodigo)

export function tokensNotice(n: number) {
  if (n <= 0) return ''
  return t(n === 1 ? 'settings.security.tokensKeepAfter.one' : 'settings.security.tokensKeepAfter.other', {
    n,
  })
}

export const labelDelete = (n: number) =>
  t(n === 1 ? 'settings.security.deleteToken.one' : 'settings.security.deleteToken.other', { n })

export function changedPassword(r: { tokensApagados?: number; tokensMantidos?: number }) {
  const parts: string[] = [t('settings.security.passwordChanged')]
  if (r.tokensApagados)
    parts.push(
      t(
        r.tokensApagados === 1
          ? 'settings.security.tokensDeleted.one'
          : 'settings.security.tokensDeleted.other',
        {
          n: r.tokensApagados,
        },
      ),
    )
  if (r.tokensMantidos)
    parts.push(
      t(r.tokensMantidos === 1 ? 'settings.security.tokensKept.one' : 'settings.security.tokensKept.other', {
        n: r.tokensMantidos,
      }),
    )
  return parts.join(' ')
}
