import { type Execucao, partesDoQuando, quandoNoFuso } from '@broto/tipos'
import { t } from './i18n'

export const emPausa = (e: Execucao, agora = Date.now()) =>
  e.estado === 'na_fila' && e.tentarEm !== null && e.tentarEm - agora > 60_000

export const vaiComecar = (e: Execucao, agora = Date.now()) => e.estado === 'na_fila' && !emPausa(e, agora)

export function quandoVolta(e: Execucao, fuso: string, agora = Date.now()) {
  const quando = e.tentarEm ?? agora
  const q = quandoNoFuso(quando, fuso, agora)
  return partesDoQuando(quando, fuso, agora).dia === 'hoje'
    ? t('common.pause.returnsAt', { when: q })
    : t('common.pause.returns', { when: q })
}
