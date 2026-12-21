import type { en } from './en'
import { ajustes } from './pt-BR/ajustes'
import { biblioteca } from './pt-BR/biblioteca'
import { trabalho } from './pt-BR/trabalho'

export const ptBR: Record<keyof typeof en, string> = { ...ajustes, ...biblioteca, ...trabalho }
