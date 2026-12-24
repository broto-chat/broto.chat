import { plural, t } from '../common/i18n'

export function hashToken(hash: string): string | null {
  const m = /^#?(?:.*&)?t=([^&]+)/.exec(hash)
  if (!m?.[1]) return null
  try {
    return decodeURIComponent(m[1])
  } catch {
    return null
  }
}

export function waitText(seconds: number): string {
  if (seconds < 60) return t('shell.password.wait', { time: plural('shell.password.seconds', seconds) })
  const min = Math.ceil(seconds / 60)
  return t('shell.password.wait', { time: plural('shell.password.minutes', min) })
}

export function newPasswordError(password: string, repeat: string): string {
  if (password.length < 8) return t('shell.password.tooShort')
  if (password !== repeat) return t('shell.password.mismatch')
  return ''
}
