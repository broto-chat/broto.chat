import type { Agente } from './agente'
import type { Conexao } from './apps'
import type { ItemCofre } from './cofre'
import type { Conversa, Mensagem, MensagemAgendada } from './conversa'
import type { CargoTime, Setor } from './equipe'
import type { Aprovacao, Delegacao, Execucao } from './execucao'
import type { Mudanca, Proposta } from './gestao'
import type { Id } from './id'
import type { EstadoTela, Maquina } from './maquina'
import type { Habilidade, Memoria, PaginaWiki } from './memoria'
import type { EventoAgenda, Reuniao, TrechoReuniao } from './reuniao'
import type { Entrega, Rotina, Tarefa } from './tarefa'

export const INICIADORES = ['person', 'routine', 'handoff', 'goal', 'memory', 'system', 'unrecorded'] as const

export type IniciadorEvento = (typeof INICIADORES)[number]

export const INICIADORES_SEM_OLHAR: readonly IniciadorEvento[] = ['routine', 'handoff', 'goal', 'memory']

export interface Evento {
  id: Id
  workspaceId: Id
  tipo: string
  atorTipo: 'pessoa' | 'agente' | 'sistema'
  atorId: Id | null
  iniciador: IniciadorEvento
  iniciadorId: Id | null
  resumo: string
  dados: Record<string, unknown>
  criadoEm: number
}

export type Aviso =
  | { tipo: 'mensagem'; conversaId: Id; mensagem: Mensagem }
  | { tipo: 'mensagem-alterada'; conversaId: Id; mensagem: Mensagem }
  | { tipo: 'agendada'; agendada: MensagemAgendada }
  | { tipo: 'reuniao'; reuniao: Reuniao; removida?: boolean }
  | { tipo: 'reuniao-trecho'; reuniaoId: Id; pessoaId: Id; trecho: TrechoReuniao; removido?: boolean }
  | {
      tipo: 'reuniao-transcricao'
      reuniaoId: Id
      pessoaId: Id
      trechos: TrechoReuniao[] | null
      motivo?: string
    }
  | { tipo: 'reuniao-comecando'; pessoaId: Id; evento: EventoAgenda }
  | { tipo: 'agente'; agente: Agente }
  | { tipo: 'execucao'; execucao: Execucao }
  | { tipo: 'aprovacao'; aprovacao: Aprovacao }
  | { tipo: 'delegacao'; delegacao: Delegacao }
  | { tipo: 'tarefa'; tarefa: Tarefa }
  | { tipo: 'rotina'; rotina: Rotina }
  | { tipo: 'conversa'; conversa: Conversa; removida?: boolean }
  | { tipo: 'memoria'; memoria: Memoria; removida?: boolean }
  | { tipo: 'habilidade'; habilidade: Habilidade; removida?: boolean }
  | { tipo: 'entrega'; entrega: Entrega }
  | { tipo: 'conexao'; conexao: Conexao; removida?: boolean }
  | { tipo: 'pagina'; pagina: PaginaWiki; removida?: boolean }
  | { tipo: 'maquina'; maquina: Maquina; removida?: boolean }
  | { tipo: 'tela'; tela: EstadoTela }
  | { tipo: 'tela_uso'; maquinaId: Id; agenteId: Id; em: number }
  | { tipo: 'cofre'; item: ItemCofre; removido?: boolean }
  | { tipo: 'contas_ia'; workspaceId: Id }
  | { tipo: 'integracoes'; workspaceId: Id }
  | { tipo: 'setor'; setor: Setor; removido?: boolean }
  | { tipo: 'cargoTime'; cargo: CargoTime; removido?: boolean }
  | { tipo: 'membros' }
  | { tipo: 'workspace' }
  | {
      tipo: 'disco'
      travado: boolean
      desde: number | null
      livre: number | null
      total: number | null
      destravaCom: number
    }
  | { tipo: 'proposta'; proposta: Proposta }
  | { tipo: 'mudanca'; mudanca: Mudanca }
  | { tipo: 'escopo'; conversaId: Id; agenteId: Id }
