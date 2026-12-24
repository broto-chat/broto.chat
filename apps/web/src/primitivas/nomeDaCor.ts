import type { CorBroto } from '@broto/tipos'
import type { Chave } from '../comum/i18n'
import { CORES } from './IconePerfil'

export const NOME_COR_BROTO: Record<CorBroto, Chave> = { ...CORES, creme: 'ui.color.creme' }
