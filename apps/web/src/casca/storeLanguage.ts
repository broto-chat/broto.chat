import { listenState } from '../cliente/store'
import { currentLanguage } from '../comum/i18n'

export function enableLanguageOnStore() {
  const apply = () => document.documentElement.setAttribute('lang', currentLanguage())
  apply()
  listenState(apply)
}
