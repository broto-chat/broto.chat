import { ouveEstado } from '../cliente/store'
import { idiomaAtual } from '../comum/i18n'

export function ligaIdiomaAoStore() {
  const aplica = () => document.documentElement.setAttribute('lang', idiomaAtual())
  aplica()
  ouveEstado(aplica)
}
