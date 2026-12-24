import {
  type Agent,
  type Conversation,
  describeError,
  type Id,
  type Routine,
  type Run,
  type Step,
  type Workspace,
} from '@broto/tipos'
import { next } from '@broto/tipos/cron'
import { tradutorNucleo } from '../catalogos/nucleo'
import { envelope } from '../conteudoDeFora'
import { agora } from './comum'
import { MotorVigias } from './vigias'

export abstract class MotorRotinas extends MotorVigias {
  direta(workspaceId: Id, pessoaId: Id, agente: Agent): Conversation {
    const c = this.db.directWithAgent(workspaceId, pessoaId, agente.id)
    if (c) return c
    const nova = this.db.createConversation(
      workspaceId,
      'direct',
      agente.nome,
      [
        { tipo: 'person', id: pessoaId },
        { tipo: 'agent', id: agente.id },
      ],
      { agenteId: agente.id },
    )
    this.avisa(workspaceId, { tipo: 'conversa', conversa: nova })
    return nova
  }

  protected conversaDaRotina(r: Routine, agente: Agent, ws: Workspace) {
    if (r.conversaId) return r.conversaId
    return agente.responsavelId ? this.direta(ws.id, agente.responsavelId, agente).id : null
  }

  disparaRotina(r: Routine, extra = '', chave: string | null = null, externo = false, titulo = r.nome) {
    const agente = this.db.agent(r.agenteId)
    const ws = this.db.workspace(r.workspaceId)
    if (!agente || !ws || agente.arquivado || agente.pausado) return null
    const { evento, novo } = this.recebe({
      workspaceId: ws.id,
      agenteId: agente.id,
      tipo: externo ? 'webhook' : 'routine',
      chave: chave ? `webhook:${r.id}:${chave}` : null,
      conversaId: this.conversaDaRotina(r, agente, ws),
      rotinaId: r.id,
      pessoaId: agente.responsavelId,
      texto: extra
        ? `${r.instrucao}\n\nDados recebidos:\n${envelope('webhook', extra.slice(0, 8000))}`
        : r.instrucao,
      titulo,
    })
    if (novo) {
      const atual = this.db.updateRoutine(r.id, { ultimaEm: agora(), ultimoEstado: 'queued' })
      if (atual) this.avisa(ws.id, { tipo: 'rotina', rotina: atual })
    }
    return { evento, novo }
  }

  verificaRotinas(t = agora()) {
    for (const r of this.db.expiredRoutines(t)) {
      const agente = this.db.agent(r.agenteId)
      const ws = this.db.workspace(r.workspaceId)
      if (!agente || !ws || agente.arquivado) {
        this.db.updateRoutine(r.id, { ativa: false })
        continue
      }
      const unica = r.quando === 'once'
      let proximaEm: number | null = null
      if (!unica) {
        try {
          proximaEm = next(r.quando, t, ws.ajustes.fuso)
        } catch {
          proximaEm = null
        }
      }
      const fim = unica || proximaEm === null ? { ativa: false } : {}
      if (agente.pausado) {
        this.db.updateRoutine(r.id, { proximaEm, ...fim })
        continue
      }
      if (!this.db.advanceRoutine(r.id, r.proximaEm, { proximaEm, ultimaEm: t, ...fim })) continue
      this.recebe({
        workspaceId: ws.id,
        agenteId: agente.id,
        tipo: 'routine',
        chave: `timer:${r.id}:${r.proximaEm}`,
        conversaId: this.conversaDaRotina(r, agente, ws),
        rotinaId: r.id,
        pessoaId: agente.responsavelId,
        texto: r.instrucao,
        titulo: r.nome,
      })
      const atual = this.db.routine(r.id)
      if (atual) this.avisa(ws.id, { tipo: 'rotina', rotina: atual })
    }
  }

  bate(t = agora()) {
    this.db.renewLeases(this.workerId, [...this.emCurso.keys()], this.leaseMs)
    const caidas = this.db.runsWithoutOwner(t)
    if (this.db.recoverRuns(t) > 0) {
      for (const e of caidas) this.marcaInterrompida(e)
      this.enfileira()
    }
  }

  protected marcaInterrompida(e: Run) {
    const agente = this.db.agent(e.agenteId)
    const { t } = tradutorNucleo(this.idiomaDaVez(e.pessoaId, agente))
    this.db.register({
      workspaceId: e.workspaceId,
      tipo: 'execucao.interrompida',
      atorTipo: 'system',
      atorId: null,
      resumo: t('rotina.interrompida', { quem: agente ? ` (${agente.nome})` : '' }),
      dados: { execucaoId: e.id, agenteId: e.agenteId },
    })
    const textos = (['en', 'pt-BR'] as const).map((i) => tradutorNucleo(i).t('rotina.reiniciado'))
    const texto = t('rotina.reiniciado')
    const jaAvisou = e.passos.some((p) => textos.includes(p.texto))
    const passo: Step = { texto, estado: 'esperando', em: agora() }
    this.db.updateRun(e.id, { passos: [...e.passos, passo] })
    if (agente && !jaAvisou && !e.rotinaId && !e.segundoPlano && !this.semPessoa(e))
      this.posta(e, agente, texto, [])
  }

  inicia(intervaloMs: number) {
    this.bate()
    this.enfileira()
    this.batimento = setInterval(() => this.bate(), Math.max(1000, Math.floor(this.leaseMs / 3)))
    this.relogio = setInterval(() => {
      if (this.trava) return
      this.verificaRotinas()
      this.verificaPrazos()
      this.verificaVigias().catch((erro) => console.error('[motor] vigias', describeError(erro)))
      this.enfileira()
      this.curaMemorias().catch((erro) => console.error('[motor] curadoria', describeError(erro)))
    }, intervaloMs)
    this.verificaRotinas()
    this.verificaPrazos()
  }
}
