import { type Execucao, quandoNoFuso } from '@broto/tipos'
import { t } from './i18n'

export const emPausa = (e: Execucao, agora = Date.now()) =>
  e.estado === 'na_fila' && e.tentarEm !== null && e.tentarEm - agora > 60_000

export const vaiComecar = (e: Execucao, agora = Date.now()) => e.estado === 'na_fila' && !emPausa(e, agora)

export function quandoVolta(e: Execucao, fuso: string, agora = Date.now()) {
  const q = quandoNoFuso(e.tentarEm ?? agora, fuso, agora)
  return q.includes('às') ? t('common.pause.returns', { when: q }) : t('common.pause.returnsAt', { when: q })
}
