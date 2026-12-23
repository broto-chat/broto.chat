import { acessoEfetivo, descreveErro, type EventoEntrada, type Execucao, type Id } from '@broto/tipos'
import { tradutorNucleo } from '../catalogos/nucleo'
import { disponiveis } from '../ferramentas'
import { DA_MAQUINA } from '../ferramentas/comum'
import { ErroHabilidade, type HabilidadeDaExecucao, habilidadeDaExecucao } from '../habilidadeDaExecucao'
import type { Turno } from '../historico'
import { agora, camposDaExecucao } from './comum'
import { MotorRoda } from './roda'

export abstract class MotorFila extends MotorRoda {
  consomeEventos(t = agora()) {
    const criadas: Execucao[] = []
    this.db.transacao(() => {
      const prontos = this.db.eventosProntos(t)
      if (!prontos.length) return
      const ocupados = this.db.agentesOcupados()
      const lotes = new Map<string, EventoEntrada[]>()
      for (const ev of prontos) {
        if (ocupados.has(ev.agenteId)) continue
        const k = [ev.agenteId, ev.tipo, ev.conversaId, ev.threadId, ev.tarefaId, ev.rotinaId].join('|')
        lotes.set(k, [...(lotes.get(k) ?? []), ev])
      }
      const usados = new Set<Id>()
      for (const lote of lotes.values()) {
        const p = lote[0] as EventoEntrada
        if (usados.has(p.agenteId)) continue
        const agente = this.db.agente(p.agenteId)
        if (!agente || agente.arquivado) {
          for (const ev of lote) this.db.descartaEvento(ev.id)
          continue
        }
        if (p.tipo === 'webhook') {
          const n = this.freios.resumeAlerta(
            p.agenteId,
            `${p.rotinaId ?? ''}|${p.titulo || p.texto.slice(0, 80)}`,
            t,
          )
          if (n > 0) {
            for (const ev of lote) this.db.descartaEvento(ev.id)
            this.db.registra({
              workspaceId: p.workspaceId,
              tipo: 'freio.alerta',
              atorTipo: 'sistema',
              atorId: null,
              resumo: tradutorNucleo(this.idiomaDe(agente)).plural('fila.alertaResumo', n, {
                titulo: p.titulo || p.texto.slice(0, 60),
              }),
              dados: { agenteId: p.agenteId, repeticoes: n, eventos: lote.length },
            })
            continue
          }
        }
        if (!this.freios.podeIniciar(p.agenteId, t)) {
          const dePessoa = p.tipo === 'message' || p.tipo === 'continue' || p.tipo === 'redo'
          if (dePessoa) {
            usados.add(p.agenteId)
            if (p.conversaId && this.freios.deveAvisarTeto(p.agenteId, t)) {
              const m = this.db.criaMensagem({
                conversaId: p.conversaId,
                threadId: p.threadId,
                autorTipo: 'agente',
                autorId: agente.id,
                texto: tradutorNucleo(this.idiomaDaVez(p.pessoaId, agente)).t('fila.teto.aviso'),
                partes: [],
                execucaoId: null,
              })
              this.avisa(p.workspaceId, { tipo: 'mensagem', conversaId: p.conversaId, mensagem: m })
            }
            continue
          }
          for (const ev of lote) this.db.descartaEvento(ev.id)
          this.db.registra({
            workspaceId: p.workspaceId,
            tipo: 'freio.teto',
            atorTipo: 'sistema',
            atorId: null,
            resumo: tradutorNucleo(this.idiomaDe(agente)).t('fila.teto.recusado', { nome: agente.nome }),
            dados: { agenteId: p.agenteId, eventos: lote.length },
          })
          continue
        }
        usados.add(p.agenteId)
        const ultimo = lote.at(-1) as EventoEntrada
        const e = this.db.criaExecucao({
          workspaceId: p.workspaceId,
          agenteId: p.agenteId,
          conversaId: p.conversaId,
          threadId: p.threadId,
          tarefaId: p.tarefaId,
          rotinaId: p.rotinaId,
          pessoaId: ultimo.pessoaId,
          pedido: pedidoDoLote(lote),
          titulo: p.titulo || p.texto.slice(0, 80),
        })
        this.db.ligaEventos(
          lote.map((ev) => ev.id),
          e.id,
        )
        criadas.push(e)
      }
    })
    for (const e of criadas) this.avisa(e.workspaceId, { tipo: 'execucao', execucao: e })
    return criadas.length
  }

  protected fechaEventos(execucaoId: Id) {
    const e = this.db.execucao(execucaoId)
    if (!e) return
    if (e.estado === 'ready') this.db.fechaEventos(e.id, 'done')
    else if (e.estado === 'failed' || e.estado === 'stopped') this.db.fechaEventos(e.id, 'failed')
  }

  async ocioso(limiteMs = 5000) {
    const fim = agora() + limiteMs
    while (agora() < fim) {
      if (this.emCurso.size === 0 && !this.db.proximaNaFila() && !this.db.temEventosPendentes()) return
      await Bun.sleep(10)
    }
    throw new Error('the engine did not become idle in time')
  }

  protected processa() {
    if (this.trava) return
    this.consomeEventos()
    const max = this.o.paralelas ?? 4
    while (this.emCurso.size < max) {
      const rodando = this.db.pegaDaFila(this.workerId, this.leaseMs)
      if (!rodando) return
      const e = rodando
      const ctrl = new AbortController()
      this.emCurso.set(e.id, ctrl)
      this.avisa(e.workspaceId, { tipo: 'execucao', execucao: rodando })
      this.marcaDelegacao(rodando, 'working')
      const inicio = agora()
      this.log.info('run started', camposDaExecucao(e))
      this.rodaComFreio(rodando, ctrl.signal)
        .catch((erro) => this.log.error('run failed', { ...camposDaExecucao(e), erro: descreveErro(erro) }))
        .finally(() => {
          this.log.info('run finished', {
            ...camposDaExecucao(e),
            estado: this.db.execucao(e.id)?.estado ?? null,
            ms: agora() - inicio,
          })
          this.emCurso.delete(e.id)
          this.fechaEventos(e.id)
          this.processa()
        })
    }
  }

  protected async rodaComFreio(e: Execucao, sinal: AbortSignal) {
    const agente = this.db.agente(e.agenteId)
    if (agente?.provedor !== 'ollama') return this.roda(e, sinal)
    const max = this.o.paralelasLocais ?? 2
    while (this.locaisRodando >= max) {
      if (sinal.aborted) return
      const saiu = await new Promise<boolean>((ok) => {
        const vez = () => {
          sinal.removeEventListener('abort', aborta)
          ok(false)
        }
        const aborta = () => {
          const i = this.esperaLocal.indexOf(vez)
          if (i >= 0) this.esperaLocal.splice(i, 1)
          ok(true)
        }
        this.esperaLocal.push(vez)
        sinal.addEventListener('abort', aborta, { once: true })
      })
      if (saiu) return
    }
    this.locaisRodando++
    try {
      await this.roda(e, sinal)
    } finally {
      this.locaisRodando--
      this.esperaLocal.shift()?.()
    }
  }

  rascunhoDeHabilidade(execucaoId: Id): HabilidadeDaExecucao {
    const e = this.db.execucao(execucaoId)
    if (!e) throw new ErroHabilidade('Run not found.')
    const agente = this.db.agente(e.agenteId)
    const ws = agente ? this.db.workspace(agente.workspaceId) : null
    if (!agente || !ws) throw new ErroHabilidade('Run not found.')
    const acesso = {
      ...agente,
      acessos: { ...agente.acessos, gestao: acessoEfetivo(agente, 'gestao', ws.ajustes.principalId) },
    }
    const kit = [
      ...disponiveis(acesso.acessos).filter((f) => acesso.maquinaId || !DA_MAQUINA.has(f.nome)),
      ...(this.o.apps?.ferramentasPara(acesso) ?? []),
    ]
    const aprovadas = new Set(
      this.db
        .aprovacoesDaExecucao(e.id)
        .map((a) => (a as { chamadaId?: string }).chamadaId)
        .filter((x): x is string => !!x),
    )
    return habilidadeDaExecucao(
      e,
      this.db.historico<Turno>(e.id),
      (nome) => kit.find((f) => f.nome === nome),
      aprovadas,
    )
  }
}

export function pedidoDoLote(lote: EventoEntrada[]) {
  if (lote.length === 1) return (lote[0] as EventoEntrada).texto
  const corpo = lote.map((ev, i) => `${i + 1}. ${ev.texto}`).join('\n\n')
  return `${lote.length} messages arrived in a row. Answer all of them at once, in a single reply:\n\n${corpo}`
}
