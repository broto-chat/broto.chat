import { type Parametros, preenche } from '@broto/tipos'

export type Campos = Record<string, string | number | Error>

const textos = (campos?: Campos): Parametros | undefined =>
  campos &&
  Object.fromEntries(
    Object.entries(campos).map(([nome, valor]) => [nome, valor instanceof Error ? valor.message : valor]),
  )

export class Falha extends Error {
  constructor(
    readonly chave: string,
    readonly parametros?: Campos,
  ) {
    super(preenche(chave, textos(parametros)))
  }
}
