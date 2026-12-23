import type { Aprovacao, Aviso, Entrega, Execucao, Id } from '@broto/tipos'

export interface VisaoDoAviso {
  pessoaId: Id
  tudo: boolean
  ve: (agenteId: Id) => boolean
  setores: ReadonlySet<Id>
  auditoria: boolean
  decide: (agenteId: Id) => boolean
}

type ConversaApagada = null

export type Participa = (conversaId: Id) => boolean | ConversaApagada

export function execucaoPara(e: Execucao, participa: Participa): Execucao {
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

export function aprovacaoPara(
  ap: Aprovacao,
  participa: Participa,
  decide: (agenteId: Id) => boolean,
): Aprovacao {
  if (!ap.conversaId || participa(ap.conversaId) === true || decide(ap.agenteId)) return ap
  const { versao: _versao, ...resto } = ap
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

type ExecucaoSemConversa = null
type ExecucaoApagada = undefined

export type ConversaDaExecucao = (execucaoId: Id) => Id | ExecucaoSemConversa | ExecucaoApagada

export function entregaVisivel(
  e: Pick<Entrega, 'agenteId' | 'execucaoId'>,
  v: Pick<VisaoDoAviso, 've' | 'decide'>,
  participa: Participa,
  conversaDaExecucao: ConversaDaExecucao,
): boolean {
  if (!v.ve(e.agenteId)) return false
  if (!e.execucaoId) return true
  const conversa = conversaDaExecucao(e.execucaoId)
  if (conversa === undefined) return v.decide(e.agenteId)
  return !conversa || participa(conversa) === true || v.decide(e.agenteId)
}

export function avisoVisivel(
  a: Aviso,
  v: VisaoDoAviso,
  participa: Participa,
  conversaDaExecucao: ConversaDaExecucao,
): Aviso | null {
  const ou = (ok: boolean) => (ok ? a : null)
  const doAgente = (id: Id | null) => id === null || v.ve(id)
  switch (a.tipo) {
    case 'mensagem':
    case 'mensagem-alterada':
      return ou(participa(a.conversaId) === true)
    case 'escopo':
      return ou(participa(a.conversaId) === true && v.ve(a.agenteId))
    case 'agendada':
      return ou(a.agendada.pessoaId === v.pessoaId)
    case 'reuniao':
      return ou(a.reuniao.pessoaId === v.pessoaId)
    case 'reuniao-trecho':
    case 'reuniao-transcricao':
    case 'reuniao-comecando':
      return ou(a.pessoaId === v.pessoaId)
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
      return ou(v.ve(a.agente.id))
    case 'execucao':
      if (!v.ve(a.execucao.agenteId)) return null
      return { ...a, execucao: execucaoPara(a.execucao, participa) }
    case 'aprovacao':
      if (!v.ve(a.aprovacao.agenteId) && !v.decide(a.aprovacao.agenteId)) return null
      return { ...a, aprovacao: aprovacaoPara(a.aprovacao, participa, v.decide) }
    case 'delegacao':
      return ou(v.ve(a.delegacao.deAgenteId) || v.ve(a.delegacao.paraAgenteId))
    case 'tarefa':
      return ou(doAgente(a.tarefa.agenteId))
    case 'rotina':
      return ou(v.ve(a.rotina.agenteId))
    case 'memoria':
      return ou(v.ve(a.memoria.agenteId))
    case 'habilidade':
      return ou(doAgente(a.habilidade.agenteId))
    case 'entrega':
      return ou(entregaVisivel(a.entrega, v, participa, conversaDaExecucao))
    case 'pagina':
      return ou(v.tudo || !a.pagina.setorId || v.setores.has(a.pagina.setorId))
    case 'tela':
      return ou(v.ve(a.tela.agenteId))
    case 'tela_uso':
      return ou(v.ve(a.agenteId))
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
      return ou(v.tudo || v.setores.has(a.setor.id))
    case 'proposta':
      return ou(v.ve(a.proposta.agenteId))
    case 'mudanca': {
      const m = a.mudanca
      return ou(
        v.auditoria ||
          (m.alvoTipo === 'agente' && v.ve(m.alvoId)) ||
          m.alvoTipo === 'rotina' ||
          (m.alvoTipo === 'pessoa' && m.alvoId === v.pessoaId),
      )
    }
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
      const _tipoSemRegraDeVisibilidade: never = a
      return null
    }
  }
}

export const MUDA_VISAO: ReadonlySet<Aviso['tipo']> = new Set([
  'membros',
  'workspace',
  'agente',
  'setor',
  'conversa',
])
