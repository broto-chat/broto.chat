import type { Area } from '../http/context'
import { rotas as agentes } from './agentes'
import { rotas as aprovacoes } from './aprovacoes'
import { rotas as auditoria } from './auditoria'
import { rotas as caixa } from './caixa'
import { rotas as claudeCode } from './claudeCode'
import { rotas as codex } from './codex'
import { rotas as cofre } from './cofre'
import { rotas as conexoes } from './conexoes'
import { rotas as conta } from './conta'
import { rotas as contasIa } from './contasIa'
import { rotas as conversas } from './conversas'
import { rotas as convites } from './convites'
import { rotas as disco } from './disco'
import { rotas as entregas } from './entregas'
import { rotas as equipe } from './equipe'
import { rotas as erros } from './erros'
import { rotas as eventos } from './eventos'
import { rotas as execucoes } from './execucoes'
import { rotas as gancho } from './gancho'
import { rotas as gatilho } from './gatilho'
import { rotas as github } from './github'
import { rotas as gravacoes } from './gravacoes'
import { rotas as habilidades } from './habilidades'
import { rotas as integracoes } from './integracoes'
import { rotas as maquinaPrograma } from './maquinaPrograma'
import { rotas as maquinas } from './maquinas'
import { rotas as mcp } from './mcp'
import { rotas as memorias } from './memorias'
import { rotas as mensagens } from './mensagens'
import { rotas as mudancas } from './mudancas'
import { rotas as notas } from './notas'
import { rotas as oauth } from './oauth'
import { rotas as pessoas } from './pessoas'
import { rotas as preferencias } from './preferencias'
import { rotas as provedores } from './provedores'
import { rotas as push } from './push'
import { rotas as reunioes } from './reunioes'
import { rotas as rotinas } from './rotinas'
import { rotas as saude } from './saude'
import { rotas as scim } from './scim'
import { rotas as senha } from './senha'
import { rotas as servidor } from './servidor'
import { rotas as sistema } from './sistema'
import { rotas as sso } from './sso'
import { rotas as tarefas } from './tarefas'
import { rotas as telegram } from './telegram'
import { rotas as time } from './time'
import { rotas as uso } from './uso'
import { rotas as v1 } from './v1'
import { rotas as voz } from './voz'
import { rotas as wiki } from './wiki'
import { rotas as workspace } from './workspace'
import { rotas as zeladoria } from './zeladoria'

export const AREAS = [
  agentes,
  aprovacoes,
  auditoria,
  caixa,
  claudeCode,
  codex,
  cofre,
  conexoes,
  conta,
  contasIa,
  conversas,
  convites,
  disco,
  entregas,
  equipe,
  erros,
  eventos,
  execucoes,
  gancho,
  gatilho,
  github,
  gravacoes,
  habilidades,
  integracoes,
  maquinaPrograma,
  maquinas,
  mcp,
  memorias,
  mensagens,
  mudancas,
  notas,
  oauth,
  pessoas,
  preferencias,
  provedores,
  push,
  reunioes,
  rotinas,
  saude,
  scim,
  senha,
  servidor,
  sistema,
  sso,
  tarefas,
  telegram,
  time,
  uso,
  v1,
  voz,
  wiki,
  workspace,
  zeladoria,
] as const satisfies readonly Area[]
