import type { Area } from '../servidor'
import { rotas as agentes } from './agentes'
import { rotas as aprovacoes } from './aprovacoes'
import { rotas as auditoria } from './auditoria'
import { rotas as caixa } from './caixa'
import { rotas as cofre } from './cofre'
import { rotas as conexoes } from './conexoes'
import { rotas as contasIa } from './contasIa'
import { rotas as conversas } from './conversas'
import { rotas as convites } from './convites'
import { rotas as entregas } from './entregas'
import { rotas as equipe } from './equipe'
import { rotas as execucoes } from './execucoes'
import { rotas as habilidades } from './habilidades'
import { rotas as integracoes } from './integracoes'
import { rotas as maquinas } from './maquinas'
import { rotas as memorias } from './memorias'
import { rotas as mensagens } from './mensagens'
import { rotas as mudancas } from './mudancas'
import { rotas as operacao } from './operacao'
import { rotas as pessoas } from './pessoas'
import { rotas as preferencias } from './preferencias'
import { rotas as provedores } from './provedores'
import { rotas as push } from './push'
import { rotas as reunioes } from './reunioes'
import { rotas as rotinas } from './rotinas'
import { rotas as scim } from './scim'
import { rotas as sso } from './sso'
import { rotas as tarefas } from './tarefas'
import { rotas as time } from './time'
import { rotas as uso } from './uso'
import { rotas as voz } from './voz'
import { rotas as wiki } from './wiki'
import { rotas as workspace } from './workspace'
import { rotas as zeladoria } from './zeladoria'

export const AREAS = [
  agentes,
  aprovacoes,
  auditoria,
  caixa,
  cofre,
  conexoes,
  contasIa,
  conversas,
  convites,
  entregas,
  equipe,
  execucoes,
  habilidades,
  integracoes,
  maquinas,
  memorias,
  mensagens,
  mudancas,
  operacao,
  pessoas,
  preferencias,
  provedores,
  push,
  reunioes,
  rotinas,
  scim,
  sso,
  tarefas,
  time,
  uso,
  voz,
  wiki,
  workspace,
  zeladoria,
] as const satisfies readonly Area[]
