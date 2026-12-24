import { funcao as agente } from './agente/rota'
import { funcao as biblioteca } from './biblioteca/rota'
import { funcao as caixa } from './caixa/rota'
import { funcao as conversa } from './conversa/rota'
import { funcao as equipe } from './equipe/rota'
import type { Funcao } from './funcao'
import { funcao as novoAgente } from './novo-agente/rota'
import { funcao as reunioes } from './reunioes/rota'
import { funcao as settings } from './settings/route'
import { funcao as trabalho } from './trabalho/rota'

export const FUNCOES: Funcao[] = [
  agente,
  biblioteca,
  caixa,
  conversa,
  equipe,
  novoAgente,
  reunioes,
  settings,
  trabalho,
]
