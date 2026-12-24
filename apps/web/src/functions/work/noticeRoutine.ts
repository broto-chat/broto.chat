import { t } from '../../common/i18n'

export function noticePhrase(reason: string): string {
  const m = reason.trim().replace(/\.$/, '')
  if (!m) return ''
  const cap = m.charAt(0).toUpperCase() + m.slice(1)
  return /^(repositório privado|private repo)/i.test(m)
    ? t('work.routines.privateRepo', { reason: cap })
    : `${cap}.`
}
