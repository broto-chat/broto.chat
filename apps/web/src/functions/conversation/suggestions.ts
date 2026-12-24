import type { Agent } from '@broto/types'
import { t } from '../../common/i18n'

export function suggestionsFor(a: Agent): string[] {
  const f = `${a.funcao} ${a.nome}`.toLowerCase()
  if (/dev|c[oó]dig|code|program/.test(f))
    return [t('chat.suggest.dev.1'), t('chat.suggest.dev.2'), t('chat.suggest.dev.3')]
  if (/pesquis|research/.test(f))
    return [t('chat.suggest.research.1'), t('chat.suggest.research.2'), t('chat.suggest.research.3')]
  if (/finan|custo|cost/.test(f))
    return [t('chat.suggest.finance.1'), t('chat.suggest.finance.2'), t('chat.suggest.finance.3')]
  if (/venda|comercial|sales/.test(f))
    return [t('chat.suggest.sales.1'), t('chat.suggest.sales.2'), t('chat.suggest.sales.3')]
  if (/qa|teste|test/.test(f)) return [t('chat.suggest.qa.1'), t('chat.suggest.qa.2'), t('chat.suggest.qa.3')]
  if (/atendi|suporte|support/.test(f))
    return [t('chat.suggest.support.1'), t('chat.suggest.support.2'), t('chat.suggest.support.3')]
  return [t('chat.suggest.default.1'), t('chat.suggest.default.2'), t('chat.suggest.default.3')]
}
