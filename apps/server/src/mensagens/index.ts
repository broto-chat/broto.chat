import { bibliotecas } from './pt-BR/bibliotecas'
import { enderecos } from './pt-BR/enderecos'
import { erros } from './pt-BR/erros'
import { saude } from './pt-BR/saude'

export const ptBR: Record<string, string> = { ...erros, ...bibliotecas, ...enderecos, ...saude }
