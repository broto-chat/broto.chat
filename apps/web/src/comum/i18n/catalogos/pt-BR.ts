import type { en } from './en'
import { ajustes } from './pt-BR/ajustes'

export const ptBR: Record<keyof typeof en, string> = { ...ajustes }
