import type { DemoPending } from '@broto/types'
import { when } from '../primitives/base'
import type { useT } from './i18n'

export function demoMissingText(t: ReturnType<typeof useT>['t'], pending: DemoPending) {
  const { missing, apelido: account, models, until } = pending
  if (missing === 'model')
    return t(models.length ? 'settings.ai.demo.missing.model' : 'settings.ai.demo.missing.modelName', {
      account,
    })
  if (missing === 'limit' && until)
    return t('settings.ai.demo.missing.limitBack', { account, when: when(until) })
  return t(`settings.ai.demo.missing.${missing}`, { account })
}
