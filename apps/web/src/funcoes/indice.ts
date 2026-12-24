import { funcao as agent } from './agent/route'
import { funcao as biblioteca } from './biblioteca/rota'
import { funcao as conversation } from './conversation/route'
import { funcao as equipe } from './equipe/rota'
import type { Funcao } from './funcao'
import { funcao as inbox } from './inbox/route'
import { funcao as meetings } from './meetings/route'
import { funcao as newAgent } from './new-agent/route'
import { funcao as settings } from './settings/route'
import { funcao as trabalho } from './trabalho/rota'

export const FUNCOES: Funcao[] = [
  agent,
  biblioteca,
  conversation,
  equipe,
  inbox,
  meetings,
  newAgent,
  settings,
  trabalho,
]
