import { type Run, timezoneWhen, whenParts } from '@broto/tipos'
import { t } from './i18n'

export const emPausa = (e: Run, agora = Date.now()) =>
  e.estado === 'queued' && e.tentarEm !== null && e.tentarEm - agora > 60_000

export const vaiComecar = (e: Run, agora = Date.now()) => e.estado === 'queued' && !emPausa(e, agora)

export function quandoVolta(e: Run, fuso: string, agora = Date.now()) {
  const quando = e.tentarEm ?? agora
  const q = timezoneWhen(quando, fuso, agora)
  return whenParts(quando, fuso, agora).dia === 'hoje'
    ? t('common.pause.returnsAt', { when: q })
    : t('common.pause.returns', { when: q })
}
