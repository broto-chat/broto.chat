import { t } from '../../comum/i18n'

export function tempoDeEspera(segundos: number) {
  const s = Math.max(1, Math.ceil(segundos))
  if (s < 60) return t('settings.security.wait.seconds', { n: s })
  return t('settings.security.wait.minutes', { n: Math.ceil(s / 60) })
}

export function relogio(segundos: number) {
  const s = Math.max(0, Math.ceil(segundos))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function esperaDoErro(x: unknown) {
  const e = (x ?? {}) as ErroLike
  return e.status === 429 && e.espera && e.espera > 0 ? e.espera : 0
}

interface ErroLike {
  status?: number
  message?: string
  espera?: number
  dados?: Record<string, unknown>
}

export function mensagemDeErro(x: unknown) {
  const e = (x ?? {}) as ErroLike
  if (e.status === 429)
    return e.espera
      ? t('settings.security.tooMany.wait', { tempo: tempoDeEspera(e.espera) })
      : t('settings.security.tooMany')
  return e.message || t('settings.security.failed')
}

export const pedeCodigo = (x: unknown) =>
  Boolean((x as ErroLike | null)?.status === 401 && (x as ErroLike).dados?.precisaCodigo)

export function avisoTokens(n: number) {
  if (n <= 0) return ''
  return t(n === 1 ? 'settings.security.tokensKeepAfter.one' : 'settings.security.tokensKeepAfter.other', {
    n,
  })
}

export const rotuloApagar = (n: number) =>
  t(n === 1 ? 'settings.security.deleteToken.one' : 'settings.security.deleteToken.other', { n })

export function senhaTrocada(r: { tokensApagados?: number; tokensMantidos?: number }) {
  const partes: string[] = [t('settings.security.passwordChanged')]
  if (r.tokensApagados)
    partes.push(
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
    partes.push(
      t(r.tokensMantidos === 1 ? 'settings.security.tokensKept.one' : 'settings.security.tokensKept.other', {
        n: r.tokensMantidos,
      }),
    )
  return partes.join(' ')
}
