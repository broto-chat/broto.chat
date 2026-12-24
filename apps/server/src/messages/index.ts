import { addresses } from './pt-BR/addresses'
import { errors } from './pt-BR/errors'
import { health } from './pt-BR/health'
import { libraries } from './pt-BR/libraries'
import { notes } from './pt-BR/notes'
import { texts } from './pt-BR/texts'

export const ptBR: Record<string, string> = {
  ...errors,
  ...libraries,
  ...addresses,
  ...health,
  ...texts,
  ...notes,
}
