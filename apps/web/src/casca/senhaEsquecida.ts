import { plural, t } from '../comum/i18n'

export function tokenDoHash(hash: string): string | null {
  const m = /^#?(?:.*&)?t=([^&]+)/.exec(hash)
  if (!m?.[1]) return null
  try {
    return decodeURIComponent(m[1])
  } catch {
    return null
  }
}

export function textoDaEspera(segundos: number): string {
  if (segundos < 60) return t('shell.password.wait', { time: plural('shell.password.seconds', segundos) })
  const min = Math.ceil(segundos / 60)
  return t('shell.password.wait', { time: plural('shell.password.minutes', min) })
}

export function erroDaSenhaNova(senha: string, repete: string): string {
  if (senha.length < 8) return t('shell.password.tooShort')
  if (senha !== repete) return t('shell.password.mismatch')
  return ''
}
