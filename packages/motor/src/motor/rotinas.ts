import {
  type Agente,
  type Conversa,
  descreveErro,
  type Execucao,
  type Id,
  type Passo,
  type Rotina,
  type Workspace,
} from '@broto/tipos'
import { proxima } from '@broto/tipos/cron'
import { tradutorNucleo } from '../catalogos/nucleo'
import { envelope } from '../conteudoDeFora'
import { agora } from './comum'
import { MotorVigias } from './vigias'

export abstract class MotorRotinas extends MotorVigias {
  direta(workspaceId: Id, pessoaId: Id, agente: Agente): Conversa {
    const c = this.db.diretaComAgente(workspaceId, pessoaId, agente.id)
    if (c) return c
    const nova = this.db.criaConversa(
      workspaceId,
      'direta',
      agente.nome,
      [
        { tipo: 'pessoa', id: pessoaId },
        { tipo: 'agente', id: agente.id },
      ],
      { agenteId: agente.id },
    )
    this.avisa(workspaceId, { tipo: 'conversa', conversa: nova })
    return nova
  }

  protected conversaDaRotina(r: Rotina, agente: Agente, ws: Workspace) {
    if (r.conversaId) return r.conversaId
    return agente.responsavelId ? this.direta(ws.id, agente.responsavelId, agente).id : null
  }

  disparaRotina(r: Rotina, extra = '', chave: string | null = null, externo = false, titulo = r.nome) {
    const agente = this.db.agente(r.agenteId)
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
      const atual = this.db.atualizaRotina(r.id, { ultimaEm: agora(), ultimoEstado: 'queued' })
      if (atual) this.avisa(ws.id, { tipo: 'rotina', rotina: atual })
    }
    return { evento, novo }
  }

  verificaRotinas(t = agora()) {
    for (const r of this.db.rotinasVencidas(t)) {
      const agente = this.db.agente(r.agenteId)
      const ws = this.db.workspace(r.workspaceId)
      if (!agente || !ws || agente.arquivado) {
        this.db.atualizaRotina(r.id, { ativa: false })
        continue
      }
      const unica = r.quando === 'once'
      let proximaEm: number | null = null
      if (!unica) {
        try {
          proximaEm = proxima(r.quando, t, ws.ajustes.fuso)
        } catch {
          proximaEm = null
        }
      }
      const fim = unica || proximaEm === null ? { ativa: false } : {}
      if (agente.pausado) {
        this.db.atualizaRotina(r.id, { proximaEm, ...fim })
        continue
      }
      if (!this.db.avancaRotina(r.id, r.proximaEm, { proximaEm, ultimaEm: t, ...fim })) continue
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
      const atual = this.db.rotina(r.id)
      if (atual) this.avisa(ws.id, { tipo: 'rotina', rotina: atual })
    }
  }

  bate(t = agora()) {
    this.db.renovaLeases(this.workerId, [...this.emCurso.keys()], this.leaseMs)
    const caidas = this.db.execucoesSemDono(t)
    if (this.db.recuperaExecucoes(t) > 0) {
      for (const e of caidas) this.marcaInterrompida(e)
      this.enfileira()
    }
  }

  protected marcaInterrompida(e: Execucao) {
    const agente = this.db.agente(e.agenteId)
    const { t } = tradutorNucleo(this.idiomaDaVez(e.pessoaId, agente))
    this.db.registra({
      workspaceId: e.workspaceId,
      tipo: 'execucao.interrompida',
      atorTipo: 'sistema',
      atorId: null,
      resumo: t('rotina.interrompida', { quem: agente ? ` (${agente.nome})` : '' }),
      dados: { execucaoId: e.id, agenteId: e.agenteId },
    })
    const textos = (['en', 'pt-BR'] as const).map((i) => tradutorNucleo(i).t('rotina.reiniciado'))
    const texto = t('rotina.reiniciado')
    const jaAvisou = e.passos.some((p) => textos.includes(p.texto))
    const passo: Passo = { texto, estado: 'esperando', em: agora() }
    this.db.atualizaExecucao(e.id, { passos: [...e.passos, passo] })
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
      this.verificaVigias().catch((erro) => this.log.error('vigias falharam', { erro: descreveErro(erro) }))
      this.enfileira()
      this.curaMemorias().catch((erro) => this.log.error('curadoria falhou', { erro: descreveErro(erro) }))
    }, intervaloMs)
    this.verificaRotinas()
    this.verificaPrazos()
  }
}
