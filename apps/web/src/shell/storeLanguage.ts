import { listenState } from '../client/store'
import { currentLanguage } from '../common/i18n'

export function enableLanguageOnStore() {
  const apply = () => document.documentElement.setAttribute('lang', currentLanguage())
  apply()
  listenState(apply)
}
