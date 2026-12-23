import { BaseBanco } from './base'
import { Agendadas } from './dominios/agendadas'
import { Agentes } from './dominios/agentes'
import { Aprovacoes } from './dominios/aprovacoes'
import { Auditoria } from './dominios/auditoria'
import { Cartoes } from './dominios/cartoes'
import { Cofre } from './dominios/cofre'
import { Conversas } from './dominios/conversas'
import { Entregas } from './dominios/entregas'
import { Execucoes } from './dominios/execucoes'
import { Gestao } from './dominios/gestao'
import { Gravacoes } from './dominios/gravacoes'
import { Habilidades } from './dominios/habilidades'
import { Integracoes } from './dominios/integracoes'
import { Maquinas } from './dominios/maquinas'
import { Pessoas } from './dominios/pessoas'
import { Push } from './dominios/push'
import { Resumos } from './dominios/resumos'
import { Reunioes } from './dominios/reunioes'
import { Sso } from './dominios/sso'
import { Time } from './dominios/time'
import { Verificacoes } from './dominios/verificacoes'

export { AVISO_CARTAO_RECUSADO, publicaCartao } from './cartao'
export { hashDoGatilho, novoId, ORDEM_DA_FILA } from './linhas'

const DOMINIOS = [
  Pessoas,
  Sso,
  Time,
  Push,
  Agentes,
  Conversas,
  Reunioes,
  Agendadas,
  Execucoes,
  Resumos,
  Gestao,
  Aprovacoes,
  Entregas,
  Habilidades,
  Cartoes,
  Gravacoes,
  Maquinas,
  Cofre,
  Integracoes,
  Auditoria,
  Verificacoes,
]

export type Banco = BaseBanco &
  Pessoas &
  Sso &
  Time &
  Push &
  Agentes &
  Conversas &
  Reunioes &
  Agendadas &
  Execucoes &
  Resumos &
  Gestao &
  Aprovacoes &
  Entregas &
  Habilidades &
  Cartoes &
  Gravacoes &
  Maquinas &
  Cofre &
  Integracoes &
  Auditoria &
  Verificacoes

class BancoMontado extends BaseBanco {}

for (const dominio of DOMINIOS)
  for (const nome of Object.getOwnPropertyNames(dominio.prototype))
    if (nome !== 'constructor')
      Object.defineProperty(
        BancoMontado.prototype,
        nome,
        Object.getOwnPropertyDescriptor(dominio.prototype, nome) ?? {},
      )

type ConstrutorDoBanco = Omit<typeof BaseBanco, 'prototype'> & {
  new (caminho?: string): Banco
  prototype: Banco
}

export const Banco = BancoMontado as ConstrutorDoBanco
