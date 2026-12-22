import { bibliotecas } from './pt-BR/bibliotecas'
import { enderecos } from './pt-BR/enderecos'
import { erros } from './pt-BR/erros'
import { notas } from './pt-BR/notas'
import { saude } from './pt-BR/saude'
import { textos } from './pt-BR/textos'

export const ptBR: Record<string, string> = {
  ...erros,
  ...bibliotecas,
  ...enderecos,
  ...saude,
  ...textos,
  ...notas,
}
