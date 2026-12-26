import type { Approval, Delivery, Id, ManagementChange, Notice, Run } from '@broto/types'

export interface NoticeView {
  pessoaId: Id
  tudo: boolean
  ve: (agentId: Id) => boolean
  setores: ReadonlySet<Id>
  auditoria: boolean
  decide: (agentId: Id) => boolean
  routineAgent: (routineId: Id) => Id | null
}

export function visibleChange(
  m: ManagementChange,
  v: Pick<NoticeView, 'pessoaId' | 'auditoria' | 've' | 'routineAgent'>,
): boolean {
  if (v.auditoria) return true
  if (m.alvoTipo === 'agente') return v.ve(m.alvoId)
  if (m.alvoTipo === 'pessoa') return m.alvoId === v.pessoaId
  if (m.alvoTipo !== 'rotina') return false
  const agent = v.routineAgent(m.alvoId)
  return agent ? v.ve(agent) : m.emNomeDe === v.pessoaId
}

type DeletedConversation = null

export type Participa = (conversationId: Id) => boolean | DeletedConversation

export function runFor(e: Run, participa: Participa): Run {
  if (!e.conversaId || participa(e.conversaId) === true) return e
  return {
    ...e,
    conversaId: null,
    threadId: null,
    pessoaId: null,
    pedido: '',
    titulo: '',
    passos: [],
    erro: null,
    reservada: true,
  }
}

export function approvalFor(
  approval: Approval,
  participa: Participa,
  decide: (agentId: Id) => boolean,
): Approval {
  if (!approval.conversaId || participa(approval.conversaId) === true || decide(approval.agenteId))
    return approval
  const { versao: _version, ...resto } = approval
  return {
    ...resto,
    conversaId: null,
    ferramenta: '',
    argumentos: {},
    titulo: '',
    resumo: '',
    motivo: '',
    reservada: true,
  }
}

type RunWithoutConversation = null
type DeletedRun = undefined

export type RunConversation = (runId: Id) => Id | RunWithoutConversation | DeletedRun

export function visibleDelivery(
  e: Pick<Delivery, 'agenteId' | 'execucaoId'>,
  v: Pick<NoticeView, 've' | 'decide'>,
  participa: Participa,
  runConversation: RunConversation,
): boolean {
  if (!v.ve(e.agenteId)) return false
  if (!e.execucaoId) return true
  const conversation = runConversation(e.execucaoId)
  if (conversation === undefined) return v.decide(e.agenteId)
  return !conversation || participa(conversation) === true || v.decide(e.agenteId)
}

export function visibleNotice(
  a: Notice,
  v: NoticeView,
  participa: Participa,
  runConversation: RunConversation,
): Notice | null {
  const or = (ok: boolean) => (ok ? a : null)
  const fromAgent = (id: Id | null) => id === null || v.ve(id)
  switch (a.tipo) {
    case 'mensagem':
    case 'mensagem-alterada':
      return or(participa(a.conversaId) === true)
    case 'escopo':
      return or(participa(a.conversaId) === true && v.ve(a.agenteId))
    case 'agendada':
      return or(a.agendada.pessoaId === v.pessoaId)
    case 'reuniao':
      return or(a.reuniao.pessoaId === v.pessoaId)
    case 'reuniao-trecho':
    case 'reuniao-transcricao':
    case 'reuniao-comecando':
      return or(a.pessoaId === v.pessoaId)
    case 'conversa': {
      const p = participa(a.conversa.id)
      if (p === true) return a
      if (p === null && a.removida) {
        const c = a.conversa
        return {
          tipo: 'conversa',
          removida: true,
          conversa: {
            id: c.id,
            workspaceId: c.workspaceId,
            tipo: c.tipo,
            nome: '',
            descricao: '',
            agenteId: null,
            criadoEm: c.criadoEm,
          },
        }
      }
      return null
    }
    case 'agente':
      return or(v.ve(a.agente.id))
    case 'execucao':
      if (!v.ve(a.execucao.agenteId)) return null
      return { ...a, execucao: runFor(a.execucao, participa) }
    case 'aprovacao':
      if (!v.ve(a.aprovacao.agenteId) && !v.decide(a.aprovacao.agenteId)) return null
      return { ...a, aprovacao: approvalFor(a.aprovacao, participa, v.decide) }
    case 'delegacao':
      return or(v.ve(a.delegacao.deAgenteId) || v.ve(a.delegacao.paraAgenteId))
    case 'tarefa':
      return or(fromAgent(a.tarefa.agenteId))
    case 'rotina':
      return or(v.ve(a.rotina.agenteId))
    case 'memoria':
      return or(v.ve(a.memoria.agenteId))
    case 'habilidade':
      return or(fromAgent(a.habilidade.agenteId))
    case 'entrega':
      return or(visibleDelivery(a.entrega, v, participa, runConversation))
    case 'pagina':
      return or(v.tudo || !a.pagina.setorId || v.setores.has(a.pagina.setorId))
    case 'tela':
      return or(v.ve(a.tela.agenteId))
    case 'tela_uso':
    case 'permissao_maquina':
      return or(v.ve(a.agenteId))
    case 'setor':
      if (a.removido) {
        const x = a.setor
        return {
          tipo: 'setor',
          removido: true,
          setor: {
            id: x.id,
            workspaceId: x.workspaceId,
            nome: '',
            cor: '',
            responsavelId: null,
            substitutoId: null,
            supervisorId: null,
            autonomia: {} as typeof x.autonomia,
            ordem: 0,
            criadoEm: x.criadoEm,
          },
        }
      }
      return or(v.tudo || v.setores.has(a.setor.id))
    case 'proposta':
      return or(v.ve(a.proposta.agenteId))
    case 'mudanca':
      return or(visibleChange(a.mudanca, v))
    case 'cofre':
    case 'conexao':
    case 'maquina':
    case 'contas_ia':
    case 'integracoes':
    case 'cargoTime':
    case 'membros':
    case 'workspace':
    case 'disco':
      return a
    default: {
      const _visibilityTypeWithoutRule: never = a
      return null
    }
  }
}

export const CHANGE_VIEW: ReadonlySet<Notice['tipo']> = new Set([
  'membros',
  'workspace',
  'agente',
  'setor',
  'conversa',
])
