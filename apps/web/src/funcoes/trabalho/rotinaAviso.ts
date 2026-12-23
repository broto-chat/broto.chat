import { t } from '../../comum/i18n'

export function fraseDoAviso(motivo: string): string {
  const m = motivo.trim().replace(/\.$/, '')
  if (!m) return ''
  const cap = m.charAt(0).toUpperCase() + m.slice(1)
  return /^(repositório privado|private repo)/i.test(m)
    ? t('work.routines.privateRepo', { reason: cap })
    : `${cap}.`
}
