import type { Agent } from './agent'
import type { Connection } from './apps'
import type { Conversation, Message, ScheduledMessage } from './conversation'
import type { Id } from './id'
import type { Machine, MacPermission, ScreenState } from './machine'
import type { ManagementChange, Proposal } from './management'
import type { EventSchedule, Meeting, MeetingSnippet } from './meeting'
import type { Memory, Skill, WikiPage } from './memory'
import type { Approval, Delegation, Run } from './run'
import type { Delivery, Routine, Task } from './task'
import type { Department, TeamRole } from './team'
import type { VaultItem } from './vault'

export const LAUNCHERS = ['person', 'routine', 'handoff', 'goal', 'memory', 'system', 'unrecorded'] as const

export type EventLauncher = (typeof LAUNCHERS)[number]

export const LAUNCHERS_WITHOUT_LOOK: readonly EventLauncher[] = ['routine', 'handoff', 'goal', 'memory']

export interface BrotoEvent {
  id: Id
  workspaceId: Id
  tipo: string
  atorTipo: 'person' | 'agent' | 'system'
  atorId: Id | null
  iniciador: EventLauncher
  iniciadorId: Id | null
  resumo: string
  dados: Record<string, unknown>
  criadoEm: number
}

export type Notice =
  | {
      tipo: 'permissao_maquina'
      maquinaId: Id
      agenteId: Id
      permissao: MacPermission
      comando: string
      em: number
    }
  | { tipo: 'mensagem'; conversaId: Id; mensagem: Message }
  | { tipo: 'mensagem-alterada'; conversaId: Id; mensagem: Message }
  | { tipo: 'agendada'; agendada: ScheduledMessage }
  | { tipo: 'reuniao'; reuniao: Meeting; removida?: boolean }
  | { tipo: 'reuniao-trecho'; reuniaoId: Id; pessoaId: Id; trecho: MeetingSnippet; removido?: boolean }
  | {
      tipo: 'reuniao-transcricao'
      reuniaoId: Id
      pessoaId: Id
      trechos: MeetingSnippet[] | null
      motivo?: string
    }
  | { tipo: 'reuniao-comecando'; pessoaId: Id; evento: EventSchedule }
  | { tipo: 'agente'; agente: Agent }
  | { tipo: 'execucao'; execucao: Run }
  | { tipo: 'aprovacao'; aprovacao: Approval }
  | { tipo: 'delegacao'; delegacao: Delegation }
  | { tipo: 'tarefa'; tarefa: Task }
  | { tipo: 'rotina'; rotina: Routine }
  | { tipo: 'conversa'; conversa: Conversation; removida?: boolean }
  | { tipo: 'memoria'; memoria: Memory; removida?: boolean }
  | { tipo: 'habilidade'; habilidade: Skill; removida?: boolean }
  | { tipo: 'entrega'; entrega: Delivery }
  | { tipo: 'conexao'; conexao: Connection; removida?: boolean }
  | { tipo: 'pagina'; pagina: WikiPage; removida?: boolean }
  | { tipo: 'maquina'; maquina: Machine; removida?: boolean }
  | { tipo: 'tela'; tela: ScreenState }
  | { tipo: 'tela_uso'; maquinaId: Id; agenteId: Id; em: number }
  | { tipo: 'cofre'; item: VaultItem; removido?: boolean }
  | { tipo: 'contas_ia'; workspaceId: Id }
  | { tipo: 'integracoes'; workspaceId: Id }
  | { tipo: 'setor'; setor: Department; removido?: boolean }
  | { tipo: 'cargoTime'; cargo: TeamRole; removido?: boolean }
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
  | { tipo: 'proposta'; proposta: Proposal }
  | { tipo: 'mudanca'; mudanca: ManagementChange }
  | { tipo: 'escopo'; conversaId: Id; agenteId: Id }
