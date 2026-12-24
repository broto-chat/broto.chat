import { fill, type Parameters } from '@broto/types'

export type Fields = Record<string, string | number | Error>

const texts = (fields?: Fields): Parameters | undefined =>
  fields &&
  Object.fromEntries(
    Object.entries(fields).map(([name, value]) => [name, value instanceof Error ? value.message : value]),
  )

export class Failure extends Error {
  constructor(
    readonly chave: string,
    readonly parametros?: Fields,
  ) {
    super(fill(chave, texts(parametros)))
  }
}
