import {
  type Agente,
  type Aprovacao,
  DELEGACAO_ABERTA,
  type Delegacao,
  type Execucao,
  type Id,
  type Idioma,
  type LugarDecisao,
  type MetodoDecisao,
  type Parte,
  SEGURAR_MIN_MS,
} from '@broto/tipos'
import { tradutorNucleo } from '../catalogos/nucleo'
import { pedeUmaPessoa } from '../ferramentas'
import type { PedidoDelegacao, Saida } from '../ferramentas/comum'
import type { Chamada, Resultado } from '../historico'
import { agora } from './comum'
import { MotorMemoria } from './memoria'

const MAX_PROFUNDIDADE = 4

const MAX_ABERTAS = 6

export class ErroDecisao extends Error {}

export type EstadoDoTime = 'ocioso' | 'trabalhando' | 'parando'

export interface SituacaoDoTime {
  estado: EstadoDoTime
  abertas: number
  agentes: Id[]
}

export type ResultadoParada =
  | { confirmou: false; situacao: SituacaoDoTime }
  | { confirmou: true; paradas: Id[]; situacao: SituacaoDoTime }

export abstract class MotorControle extends MotorMemoria {
  para(execucaoId: Id) {
    const e = this.db.execucao(execucaoId)
    if (!e || ['pronta', 'falhou', 'parada'].includes(e.estado)) return e
    this.emCurso.get(execucaoId)?.abort()
    const parada = this.db.atualizaExecucao(execucaoId, { estado: 'parada' }) as Execucao
    for (const ap of this.db.aprovacoesDaExecucao(execucaoId)) {
      if (ap.estado === 'pending') this.db.decide(ap.id, 'declined', ap.agenteId)
    }
    for (const d of this.db.delegacoesDaOrigem(execucaoId)) {
      if (!DELEGACAO_ABERTA.includes(d.estado)) continue
      const x = this.db.atualizaDelegacao(d.id, { estado: 'canceled', erro: 'whoever asked stopped' })
      if (x) this.avisa(e.workspaceId, { tipo: 'delegacao', delegacao: x })
      if (d.execucaoId) this.para(d.execucaoId)
    }
    this.fechaDelegacao(e, 'canceled', 'a person stopped the work')
    this.db.fechaEventos(e.id, 'falhou')
    this.estado(e.workspaceId, e.agenteId, 'parado')
    this.avisa(e.workspaceId, { tipo: 'execucao', execucao: parada })
    return parada
  }

  situacaoDoTime(workspaceId: Id): SituacaoDoTime {
    const abertas = this.db.execucoes(workspaceId, {
      estados: ['na_fila', 'rodando', 'esperando'],
      limite: 1000,
    })
    const agentes = [...new Set(abertas.map((e) => e.agenteId))]
    const soltando = [...this.emCurso.keys()].some((id) => this.db.execucao(id)?.workspaceId === workspaceId)
    let estado: EstadoDoTime = abertas.length ? 'trabalhando' : 'ocioso'
    if (this.parandoWs.has(workspaceId)) {
      if (soltando) estado = 'parando'
      else this.parandoWs.delete(workspaceId)
    }
    return { estado, abertas: abertas.length, agentes }
  }

  paraTudo(workspaceId: Id, pessoaId: Id, confirmado: boolean): ResultadoParada {
    const antes = this.situacaoDoTime(workspaceId)
    if (!confirmado) return { confirmou: false, situacao: antes }
    const paradas: Id[] = []
    if (antes.abertas) this.parandoWs.add(workspaceId)
    for (const e of this.db.execucoes(workspaceId, {
      estados: ['na_fila', 'rodando', 'esperando'],
      limite: 1000,
    })) {
      const r = this.para(e.id)
      if (r?.estado === 'parada') paradas.push(e.id)
    }
    if (paradas.length) {
      this.db.registra({
        workspaceId,
        tipo: 'time.parou',
        atorTipo: 'pessoa',
        atorId: pessoaId,
        resumo: tradutorNucleo(this.db.pessoa(pessoaId)?.idioma).plural('controle.parouTudo', paradas.length),
        dados: { execucoes: paradas, agentes: antes.agentes },
      })
    }
    return { confirmou: true, paradas, situacao: this.situacaoDoTime(workspaceId) }
  }

  decide(
    aprovacaoId: Id,
    estado: 'approved' | 'declined',
    pessoaId: Id,
    onde?: LugarDecisao,
    como: { metodo?: MetodoDecisao; segurouMs?: number; versao?: string } = {},
  ) {
    const antes = this.db.aprovacao(aprovacaoId)
    if (!antes) return null
    if (antes.estado !== 'pending') {
      this.ignoraDecisao(antes, estado, pessoaId, onde, como, 'ja_resolvida')
      return null
    }
    if (como.versao != null && como.versao !== antes.versao) {
      this.ignoraDecisao(antes, estado, pessoaId, onde, como, 'versao_velha')
      return null
    }
    if (estado === 'approved' && antes.irreversivel) {
      const segurou =
        (como.metodo === 'hold' || como.metodo === 'hold_keyboard') && (como.segurouMs ?? 0) >= SEGURAR_MIN_MS
      if (!segurou && como.metodo !== 'two_step')
        throw new ErroDecisao(tradutorNucleo(this.db.pessoa(pessoaId)?.idioma).t('controle.naoVolta'))
    }
    const ap = this.db.decide(aprovacaoId, estado, pessoaId, onde, como)
    if (!ap) {
      const agoraAp = this.db.aprovacao(aprovacaoId)
      if (agoraAp) this.ignoraDecisao(agoraAp, estado, pessoaId, onde, como, 'ja_resolvida')
      return null
    }
    this.avisa(ap.workspaceId, { tipo: 'aprovacao', aprovacao: ap })
    this.db.registra({
      workspaceId: ap.workspaceId,
      tipo: estado === 'approved' ? 'aprovacao.aprovada' : 'aprovacao.recusada',
      atorTipo: 'pessoa',
      atorId: pessoaId,
      resumo: tradutorNucleo(this.db.pessoa(pessoaId)?.idioma).t(
        estado === 'approved' ? 'controle.aprovou' : 'controle.recusou',
        { titulo: ap.titulo },
      ),
      dados: {
        aprovacaoId: ap.id,
        execucaoId: ap.execucaoId,
        versao: ap.versao ?? null,
        metodo: como.metodo ?? 'tap',
        onde: onde ?? null,
        irreversivel: Boolean(ap.irreversivel),
        ...(como.segurouMs != null ? { segurouMs: como.segurouMs } : {}),
      },
    })
    this.retomaSePronta(ap.execucaoId)
    this.acordaSeJaParou(ap)
    return ap
  }

  protected acordaSeJaParou(ap: Aprovacao) {
    const e = ap.execucaoId ? this.db.execucao(ap.execucaoId) : null
    if (!e || !['pronta', 'falhou', 'parada'].includes(e.estado)) return
    const agente = this.db.agente(ap.agenteId)
    if (!agente || agente.arquivado) return
    const quem = ap.decididaPor ? (this.db.pessoa(ap.decididaPor)?.nome ?? 'The person') : 'The person'
    const recado = ap.resposta && ap.resposta !== 'feito' ? ` Note: ${ap.resposta}` : ''
    const texto =
      ap.estado === 'approved'
        ? `${quem} approved "${ap.titulo}" after you stopped waiting.${recado} Resume from where you stopped: check the current state (the screen, the page, what changed) and carry on with the work.`
        : `${quem} declined "${ap.titulo}" after you stopped waiting.${recado} Do not repeat the action; if something is still missing, say what you need.`
    this.recebe({
      workspaceId: ap.workspaceId,
      agenteId: agente.id,
      tipo: 'mensagem',
      chave: `decisao:${ap.id}`,
      conversaId: e.conversaId,
      threadId: e.threadId,
      tarefaId: e.tarefaId,
      pessoaId: ap.decididaPor ?? e.pessoaId,
      texto,
      titulo: `Resume: ${ap.titulo}`.slice(0, 80),
    })
  }

  protected ignoraDecisao(
    ap: Aprovacao,
    estado: 'approved' | 'declined',
    pessoaId: Id,
    onde: LugarDecisao | undefined,
    como: { metodo?: MetodoDecisao; versao?: string },
    motivo: 'ja_resolvida' | 'versao_velha',
  ) {
    this.db.registra({
      workspaceId: ap.workspaceId,
      tipo: 'aprovacao.ignorada',
      atorTipo: 'pessoa',
      atorId: pessoaId,
      resumo:
        motivo === 'versao_velha'
          ? tradutorNucleo(this.db.pessoa(pessoaId)?.idioma).t('controle.ignoradaMudou', {
              titulo: ap.titulo,
            })
          : tradutorNucleo(this.db.pessoa(pessoaId)?.idioma).t('controle.ignoradaJa', {
              estado: ap.estado,
              titulo: ap.titulo,
            }),
      dados: {
        aprovacaoId: ap.id,
        execucaoId: ap.execucaoId,
        motivo,
        tentou: estado,
        estado: ap.estado,
        versaoPedido: ap.versao ?? null,
        versaoDecisao: como.versao ?? null,
        metodo: como.metodo ?? 'tap',
        onde: onde ?? null,
      },
    })
  }

  protected delega(e: Execucao, de: Agente, chamadaId: string, p: PedidoDelegacao, partes: Parte[]): Saida {
    const db = this.db
    const nomes = () =>
      db
        .agentes(de.workspaceId)
        .filter((a) => a.id !== de.id && !a.arquivado)
        .map((a) => a.nome)
        .slice(0, 12)
        .join(', ')
    const alvo = db.agentePorNome(de.workspaceId, p.agente.trim())
    if (!alvo) throw new Error(`there is no agent named ${p.agente}. Team agents: ${nomes()}`)
    if (alvo.id === de.id) throw new Error('you cannot ask yourself')
    if (alvo.pausado) throw new Error(`${alvo.nome} is paused; ask another agent or a person`)
    if (!p.pedido.trim()) throw new Error('say what they should do')
    const anterior = e.delegacaoId ? db.delegacao(e.delegacaoId) : null
    const cadeia = [...(anterior?.cadeia ?? []), de.id]
    if (cadeia.includes(alvo.id))
      throw new Error(
        `${alvo.nome} is already waiting for you in this chain of requests; solve it with what you have or ask a person`,
      )
    const profundidade = anterior ? anterior.profundidade + 1 : 0
    if (profundidade >= MAX_PROFUNDIDADE)
      throw new Error(
        `the chain of requests already went through ${MAX_PROFUNDIDADE} agents; solve it with what you have or ask a person`,
      )
    const abertas = db.delegacoesDaOrigem(e.id).filter((d) => DELEGACAO_ABERTA.includes(d.estado))
    const chave = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
    const igual = abertas.find((d) => d.paraAgenteId === alvo.id && chave(d.pedido) === chave(p.pedido))
    if (igual) return `I already asked ${alvo.nome} for this; the answer arrives when they finish.`
    if (abertas.length >= MAX_ABERTAS)
      throw new Error(
        `you already have ${abertas.length} requests without an answer; wait before asking for more`,
      )
    const prazoMin = Math.min(Math.max(Math.round(p.prazoMin) || 30, 2), 24 * 60)
    const d = db.criaDelegacao({
      workspaceId: de.workspaceId,
      deAgenteId: de.id,
      paraAgenteId: alvo.id,
      origemExecucaoId: e.id,
      chamadaId,
      conversaId: e.conversaId,
      pedido: p.pedido.slice(0, 4000),
      contexto: p.contexto.slice(0, 6000),
      espera: p.esperar,
      profundidade,
      cadeia,
      prazoEm: agora() + prazoMin * 60_000,
    })
    if (e.conversaId) db.adicionaParticipante(e.conversaId, { tipo: 'agente', id: alvo.id })
    const pedido = [
      `${de.nome} asked: ${d.pedido}`,
      d.contexto ? `\nWhat ${de.nome} already knows:\n${d.contexto}` : '',
      p.formato ? `\nHow the answer should come back: ${p.formato.slice(0, 1000)}` : '',
      p.limites ? `\nOutside your work here: ${p.limites.slice(0, 1000)}` : '',
      p.esperar
        ? `\n${de.nome} is waiting for your answer to continue. Reply with the complete result; if you cannot, say what is missing.`
        : '',
    ]
      .filter(Boolean)
      .join('\n')
    let conversaDoTrabalho = e.conversaId
    let threadDoTrabalho = e.threadId
    if (p.onde) {
      const nome = p.onde.replace(/^#/, '').trim().toLowerCase()
      const canal = db.canais(de.workspaceId).find((c) => c.nome.toLowerCase() === nome && !c.arquivada)
      if (!canal) throw new Error(`there is no channel ${p.onde}`)
      db.adicionaParticipante(canal.id, { tipo: 'agente', id: alvo.id })
      db.adicionaParticipante(canal.id, { tipo: 'agente', id: de.id })
      conversaDoTrabalho = canal.id
      threadDoTrabalho = null
    }
    const x = db.criaExecucao({
      workspaceId: de.workspaceId,
      agenteId: alvo.id,
      conversaId: conversaDoTrabalho,
      threadId: threadDoTrabalho,
      pessoaId: e.pessoaId,
      pedido,
      titulo: tradutorNucleo(this.idiomaDaVez(e.pessoaId, alvo)).t('controle.pedidoDe', { nome: de.nome }),
    })
    db.atualizaExecucao(x.id, { delegacaoId: d.id })
    const ligada = db.atualizaDelegacao(d.id, { execucaoId: x.id }) as Delegacao
    db.registra({
      workspaceId: de.workspaceId,
      tipo: 'agente.chamou',
      atorTipo: 'agente',
      atorId: de.id,
      resumo: tradutorNucleo(this.idiomaDe(de)).t('controle.chamou', {
        de: de.nome,
        para: alvo.nome,
        pedido: d.pedido.slice(0, 80),
      }),
      dados: { para: alvo.id, execucaoId: x.id, delegacaoId: d.id },
    })
    this.avisa(de.workspaceId, { tipo: 'delegacao', delegacao: ligada })
    partes.push({ tipo: 'delegacao', delegacaoId: d.id })
    this.enfileira(db.execucao(x.id) as Execucao)
    return p.esperar
      ? { texto: '', aguarda: d.id }
      : `${alvo.nome} will take care of it and reply in the conversation. You will not wait.`
  }

  protected respostaDe(d: Delegacao, c: Chamada): Resultado {
    const nome = this.db.agente(d.paraAgenteId)?.nome ?? 'The other agent'
    const base = { chamadaId: c.id, nome: c.nome }
    if (d.estado === 'completed')
      return { ...base, conteudo: `Reply from ${nome}:\n${d.resultado || '(replied without text)'}` }
    const porque =
      d.estado === 'expired'
        ? `${nome} did not reply in time`
        : d.estado === 'canceled'
          ? `the request to ${nome} was canceled (${d.erro ?? 'no reason'})`
          : `${nome} could not: ${d.erro ?? 'error without detail'}`
    return {
      ...base,
      conteudo: `${porque}. Decide: try another way, ask another agent or tell the person what was missing.`,
      erro: true,
    }
  }

  protected esperandoQuem(ids: Id[], idioma?: Idioma) {
    const nomes = ids
      .map((id) => this.db.delegacao(id))
      .map((d) => (d ? this.db.agente(d.paraAgenteId)?.nome : null))
      .filter(Boolean)
    const { t } = tradutorNucleo(idioma)
    return t('controle.esperando', {
      nomes: [...new Set(nomes)].join(', ') || t('controle.outroAgente'),
    })
  }

  protected retomaSePronta(execucaoId: Id) {
    const o = this.db.execucao(execucaoId)
    if (!o || o.estado !== 'esperando') return
    if (this.db.aprovacoesDaExecucao(execucaoId).some((a) => a.estado === 'pending')) return
    if (this.db.delegacoesDaOrigem(execucaoId).some((d) => d.espera && DELEGACAO_ABERTA.includes(d.estado)))
      return
    const volta = this.db.retomaExecucao(execucaoId)
    if (volta) this.enfileira(volta)
  }

  protected marcaDelegacao(e: Execucao, estado: 'working' | 'needs_info') {
    if (!e.delegacaoId) return
    const d = this.db.delegacao(e.delegacaoId)
    if (!d || !DELEGACAO_ABERTA.includes(d.estado) || d.estado === estado) return
    const x = this.db.atualizaDelegacao(d.id, { estado })
    if (x) this.avisa(e.workspaceId, { tipo: 'delegacao', delegacao: x })
  }

  protected fechaDelegacao(
    e: Execucao,
    estado: 'completed' | 'failed' | 'canceled' | 'expired',
    texto: string,
  ) {
    if (!e.delegacaoId) return
    const d = this.db.delegacao(e.delegacaoId)
    if (!d || !DELEGACAO_ABERTA.includes(d.estado)) return
    const x = this.db.atualizaDelegacao(
      d.id,
      estado === 'completed'
        ? { estado, resultado: texto.slice(0, 8000) }
        : { estado, erro: texto.slice(0, 500) },
    )
    if (!x) return
    this.avisa(e.workspaceId, { tipo: 'delegacao', delegacao: x })
    if (estado !== 'completed')
      this.db.registra({
        workspaceId: e.workspaceId,
        tipo: `delegacao.${estado}`,
        atorTipo: 'agente',
        atorId: d.paraAgenteId,
        resumo: tradutorNucleo(this.idiomaDaVez(e.pessoaId, this.db.agente(d.deAgenteId))).t(
          'controle.delegacaoResumo',
          {
            de: this.db.agente(d.deAgenteId)?.nome ?? '?',
            para: this.db.agente(d.paraAgenteId)?.nome ?? '?',
            estado,
          },
        ),
        dados: { delegacaoId: d.id },
      })
    if (d.espera) this.retomaSePronta(d.origemExecucaoId)
  }

  verificaPrazos(t = agora()) {
    for (const d of this.db.delegacoesVencidas(t)) {
      const min = Math.round((d.prazoEm - d.criadoEm) / 60_000)
      const x = this.db.atualizaDelegacao(d.id, { estado: 'expired', erro: `no reply in ${min} min` })
      if (x) this.avisa(d.workspaceId, { tipo: 'delegacao', delegacao: x })
      if (d.execucaoId) this.para(d.execucaoId)
      if (d.espera) this.retomaSePronta(d.origemExecucaoId)
    }
    for (const ap of this.db.aprovacoesPendentes()) {
      const ws = this.db.workspace(ap.workspaceId)
      const min = ws?.ajustes.autonomia.expiraEm
      if (!min || t - ap.criadoEm < min * 60_000) continue
      if (pedeUmaPessoa(ap.ferramenta)) continue
      this.expira(ap.id, t)
    }
  }

  expira(aprovacaoId: Id, t = agora()) {
    const ap = this.db.expiraAprovacao(aprovacaoId, t)
    if (!ap) return null
    this.avisa(ap.workspaceId, { tipo: 'aprovacao', aprovacao: ap })
    this.db.registra({
      workspaceId: ap.workspaceId,
      tipo: 'aprovacao.expirada',
      atorTipo: 'agente',
      atorId: ap.agenteId,
      resumo: tradutorNucleo(this.idiomaDaVez(null, this.db.agente(ap.agenteId))).t('controle.expirou', {
        titulo: ap.titulo,
      }),
      dados: { aprovacaoId: ap.id, execucaoId: ap.execucaoId },
    })
    this.retomaSePronta(ap.execucaoId)
    return ap
  }
}
