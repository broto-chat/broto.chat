import { fill, type Parameters } from '@broto/types'

export type Campos = Record<string, string | number | Error>

const textos = (campos?: Campos): Parameters | undefined =>
  campos &&
  Object.fromEntries(
    Object.entries(campos).map(([nome, valor]) => [nome, valor instanceof Error ? valor.message : valor]),
  )

export class Falha extends Error {
  constructor(
    readonly chave: string,
    readonly parametros?: Campos,
  ) {
    super(fill(chave, textos(parametros)))
  }
}
