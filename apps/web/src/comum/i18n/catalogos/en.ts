import { ajustes } from './en/ajustes'
import { biblioteca } from './en/biblioteca'
import { trabalho } from './en/trabalho'

export const en = { ...ajustes, ...biblioteca, ...trabalho } as const
