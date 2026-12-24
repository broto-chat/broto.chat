import { listenState } from '../cliente/store'
import { currentLanguage } from '../comum/i18n'

export function ligaIdiomaAoStore() {
  const aplica = () => document.documentElement.setAttribute('lang', currentLanguage())
  aplica()
  listenState(aplica)
}
