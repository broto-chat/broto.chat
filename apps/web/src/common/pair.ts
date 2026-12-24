import { t } from './i18n'

export function hashTicket(hash: string): string | null {
  const m = /^#?(?:.*&)?bilhete=([^&]+)/.exec(hash)
  if (!m?.[1]) return null
  try {
    const b = decodeURIComponent(m[1])
    return /^pc_[A-Za-z0-9_-]{20,200}$/.test(b) ? b : null
  } catch {
    return null
  }
}

export function count(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function pairingQuestion(nome: string, device: string): { titulo: string; detalhe: string } {
  return {
    titulo: t('shell.pair.title', { name: nome }),
    detalhe: t('shell.pair.detail', { device: device, name: nome }),
  }
}
