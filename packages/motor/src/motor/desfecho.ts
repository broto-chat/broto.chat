import {
  type Agente,
  DELEGACAO_ABERTA,
  descreveErro,
  type Execucao,
  type Id,
  type ItemPlano,
  leVerificacao,
  MAX_CADEIA,
  MAX_VOLTAS_TAREFA,
  type Mensagem,
  marcadosNoTexto,
  type Parte,
  type Passo,
  profundidadeDaChave,
  prometeuVoltar,
  quaseIgual,
  SISTEMA_VERIFICADOR,
  type Verificacao,
  verificaPorRegras,
  type Workspace,
} from '@broto/tipos'
import { tradutorNucleo } from '../catalogos/nucleo'
import { leAvaliacao, pedidoAvaliacao, SISTEMA_AVALIADOR } from '../curadoria'
import { acaoDe } from '../ferramentas'
import { type Ferramenta, pastaDoAgente } from '../ferramentas/comum'
import { daTarefa } from '../ferramentas/retorno'
import type { Chamada, Resposta } from '../historico'
import {
  deveAcordar,
  julgaAntesDeAcordar,
  pedidoDoJuizDeAcordar,
  SISTEMA_JUIZ_DE_ACORDAR,
} from '../juizDeAcordar'
import { DOBRA_A_PARTIR, depoisDo, JANELA, pedidoResumo, resumoExtrativo, SISTEMA_RESUMO } from '../memoria'
import { ehStatusSemNovidade } from '../status'
import { agora, resumoDe, rotuloMotor, SILENCIO, textoDoPedido } from './comum'
import { MotorControle } from './controle'

export abstract class MotorDesfecho extends MotorControle {
  protected async talvezResuma(e: Execucao, agente: Agente) {
    if (!e.conversaId) return
    const chave = `${e.conversaId}:${e.threadId ?? ''}`
    if (this.resumindo.has(chave)) return
    const anterior = this.db.resumoConversa(e.conversaId, e.threadId)
    const linhas = depoisDo(this.linhasDa(e.conversaId, e.threadId), anterior)
    if (linhas.length < JANELA + DOBRA_A_PARTIR) return
    const dobrar = linhas.slice(0, linhas.length - JANELA)
    const ultima = dobrar[dobrar.length - 1]
    if (!ultima) return
    this.resumindo.add(chave)
    try {
      let texto = ''
      if (agente.provedor !== 'demo') {
        try {
          const r = await this.provedor(agente).responde({
            sistema: SISTEMA_RESUMO,
            leve: true,
            turnos: [{ papel: 'usuario', texto: pedidoResumo(anterior?.texto ?? '', dobrar) }],
            ferramentas: [],
            modelo: agente.modelo,
            esforco: 'baixo',
            pasta: pastaDoAgente(this.o.dataDir, agente.id),
          })
          texto = r.texto.trim()
          this.db.atualizaExecucao(e.id, { tokens: r.uso })
        } catch {}
      }
      if (!texto) texto = resumoExtrativo(anterior?.texto ?? '', dobrar)
      this.db.salvaResumoConversa(
        e.conversaId,
        e.threadId,
        texto.slice(0, 6000),
        { em: ultima.em, id: ultima.id },
        (anterior?.mensagens ?? 0) + dobrar.length,
      )
    } finally {
      this.resumindo.delete(chave)
    }
  }

  protected async verifica(
    agente: Agente,
    ws: Workspace,
    e: Execucao,
    f: Ferramenta,
    c: Chamada,
    gasta: (uso: Resposta['uso']) => void,
  ) {
    const detalhe = `${c.nome} ${resumoDe(c)}`
    const porRegras = verificaPorRegras(acaoDe(f, c.argumentos), detalhe, e.pedido)
    let v: Verificacao = porRegras
    if (porRegras.permitir && ws.ajustes.autonomia.verificador === 'modelo') {
      try {
        const r = await this.provedor(agente).responde({
          sistema: SISTEMA_VERIFICADOR,
          leve: true,
          turnos: [
            {
              papel: 'usuario',
              texto: `Person's request:\n${e.pedido.slice(0, 4000)}\n\nAction the agent wants to take:\n${f.titulo(c.argumentos)}\n${detalhe.slice(0, 2000)}`,
            },
          ],
          ferramentas: [],
          modelo: agente.modelo,
          esforco: 'baixo',
          pasta: pastaDoAgente(this.o.dataDir, agente.id),
        })
        gasta(r.uso)
        v = leVerificacao(r.texto)
      } catch (erro) {
        console.error(rotuloMotor(e.id, 'verificador'), descreveErro(erro))
      }
    }
    this.ultimaVerificacao = v
    if (!v.permitir)
      this.db.registra({
        workspaceId: ws.id,
        tipo: 'autonomia.barrada',
        atorTipo: 'agente',
        atorId: agente.id,
        resumo: tradutorNucleo(this.idiomaDe(agente)).t('desfecho.barrou', {
          acao: f.titulo(c.argumentos),
          motivo: v.motivo,
        }),
        dados: { execucaoId: e.id, ferramenta: c.nome },
      })
    return v
  }

  protected postaPedido(e: Execucao, agente: Agente, aprovacaoId: Id, titulo: string) {
    if (!e.conversaId) return
    const ultima = this.db
      .mensagens(e.conversaId, e.threadId ? { threadId: e.threadId } : { limite: 1 })
      .at(-1)
    const juntaNela =
      ultima &&
      ultima.execucaoId === e.id &&
      ultima.autorTipo === 'agente' &&
      ultima.autorId === agente.id &&
      ultima.partes.length > 0 &&
      ultima.partes.every((p) => p.tipo === 'aprovacao')
    if (ultima && juntaNela) {
      const partes: Parte[] = [...ultima.partes, { tipo: 'aprovacao', aprovacaoId }]
      const m = this.db.atualizaMensagem(ultima.id, {
        texto: textoDoPedido(partes.length, titulo, this.idiomaDaVez(e.pessoaId, agente)),
        partes,
      })
      if (m) {
        this.avisa(e.workspaceId, { tipo: 'mensagem-alterada', conversaId: e.conversaId, mensagem: m })
        return
      }
    }
    this.posta(e, agente, textoDoPedido(1, titulo, this.idiomaDaVez(e.pessoaId, agente)), [
      { tipo: 'aprovacao', aprovacaoId },
    ])
  }

  protected posta(e: Execucao, agente: Agente, texto: string, partes: Parte[]) {
    if (!e.conversaId) return null
    const m = this.db.criaMensagem({
      conversaId: e.conversaId,
      threadId: e.threadId,
      autorTipo: 'agente',
      autorId: agente.id,
      texto,
      partes,
      execucaoId: e.id,
    })
    this.avisa(e.workspaceId, { tipo: 'mensagem', conversaId: e.conversaId, mensagem: m })
    return m
  }

  protected semPessoa(e: Execucao) {
    if (e.delegacaoId) return false
    const eventos = this.db.eventosDaExecucao(e.id)
    if (!eventos.length) return false
    return !eventos.some(
      (ev) =>
        (ev.tipo === 'message' &&
          (!ev.chave || ev.chave.startsWith('mensagem:') || ev.chave.startsWith('decisao:'))) ||
        ev.tipo === 'redo',
    )
  }

  protected repete(e: Execucao, agente: Agente, texto: string) {
    if (!e.conversaId || !texto) return false
    const ultima = this.db
      .mensagens(e.conversaId, e.threadId ? { threadId: e.threadId } : { limite: 3 })
      .at(-1)
    const repetiu =
      !!ultima &&
      ultima.autorTipo === 'agente' &&
      ultima.autorId === agente.id &&
      agora() - ultima.criadoEm < 30 * 60_000 &&
      quaseIgual(ultima.texto, texto, 0.35)
    if (repetiu)
      this.db.registra({
        workspaceId: e.workspaceId,
        tipo: 'agente.calou',
        atorTipo: 'agente',
        atorId: agente.id,
        resumo: tradutorNucleo(this.idiomaDe(agente)).t('desfecho.calouRepetir', { nome: agente.nome }),
        dados: { execucaoId: e.id, conversaId: e.conversaId },
      })
    return repetiu
  }

  protected statusDeNovo(e: Execucao, agente: Agente, texto: string) {
    if (!e.conversaId || !ehStatusSemNovidade(texto)) return false
    const anterior = this.db
      .mensagens(e.conversaId, e.threadId ? { threadId: e.threadId } : { limite: 30 })
      .filter(
        (m) => m.autorTipo === 'agente' && m.autorId === agente.id && agora() - m.criadoEm < 3 * 3_600_000,
      )
      .at(-1)
    const repetiu = Boolean(anterior && ehStatusSemNovidade(anterior.texto))
    if (repetiu)
      this.db.registra({
        workspaceId: e.workspaceId,
        tipo: 'agente.calou',
        atorTipo: 'agente',
        atorId: agente.id,
        resumo: tradutorNucleo(this.idiomaDe(agente)).t('desfecho.calouStatus', { nome: agente.nome }),
        dados: { execucaoId: e.id, conversaId: e.conversaId },
      })
    return repetiu
  }

  protected acordaMarcados(e: Execucao, agente: Agente, m: Mensagem) {
    const conv = e.conversaId ? this.db.conversa(e.conversaId) : null
    if (conv?.tipo !== 'canal' || !m.texto) return
    const modos = conv.respostas ?? {}
    const quemPediu = e.delegacaoId ? this.db.delegacao(e.delegacaoId)?.deAgenteId : null
    const candidatos = this.db
      .agentes(e.workspaceId)
      .filter((a) => !a.arquivado && a.id !== agente.id && a.id !== quemPediu && modos[a.id] !== 'nunca')
    const ids = marcadosNoTexto(m.texto, candidatos)
    if (!ids.length) return
    const eventos = this.db.eventosDaExecucao(e.id)
    const daPessoa = eventos.some(
      (ev) =>
        ev.tipo === 'message' && (ev.chave?.startsWith('mensagem:') || ev.chave?.startsWith('decisao:')),
    )
    const passo = (daPessoa ? 0 : Math.max(0, ...eventos.map((ev) => profundidadeDaChave(ev.chave)))) + 1
    if (passo > MAX_CADEIA) {
      this.db.registra({
        workspaceId: e.workspaceId,
        tipo: 'agente.cadeia_longa',
        atorTipo: 'agente',
        atorId: agente.id,
        resumo: tradutorNucleo(this.idiomaDe(agente)).t('desfecho.cadeiaLonga', {
          nome: agente.nome,
          max: MAX_CADEIA,
        }),
        dados: { execucaoId: e.id, conversaId: conv.id },
      })
      return
    }
    const t = agora()
    for (const id of ids) {
      const par = [agente.id, id].sort().join('|')
      const vezes = (this.pares.get(par) ?? []).filter((x) => t - x < 30 * 60_000)
      if (vezes.length >= 8) continue
      this.pares.set(par, [...vezes, t])
      const acorda = () => {
        this.db.adicionaParticipante(conv.id, { tipo: 'agente', id })
        this.recebe({
          workspaceId: e.workspaceId,
          agenteId: id,
          tipo: 'message',
          chave: `marca:${m.id}:${id}:${passo}`,
          conversaId: conv.id,
          threadId: e.threadId,
          pessoaId: e.pessoaId,
          texto: `${agente.nome} wrote in #${conv.nome}: ${m.texto}`,
          titulo: m.texto.slice(0, 80),
        })
      }
      const alvo = candidatos.find((a) => a.id === id)
      if (!alvo || !julgaAntesDeAcordar(alvo)) {
        acorda()
        continue
      }
      const juizo = this.precisaAcordar(e, alvo, agente, m.texto).then(
        (sim) => {
          if (sim) acorda()
          else
            this.db.registra({
              workspaceId: e.workspaceId,
              tipo: 'agente.nao_acordou',
              atorTipo: 'agente',
              atorId: agente.id,
              resumo: tradutorNucleo(this.idiomaDe(agente)).t('desfecho.naoAcordou', {
                alvo: alvo.nome,
                nome: agente.nome,
              }),
              dados: { execucaoId: e.id, conversaId: conv.id, mensagemId: m.id, agenteId: alvo.id },
            })
        },
        (erro) => {
          console.error(rotuloMotor(e.id, 'juiz de acordar'), descreveErro(erro))
          acorda()
        },
      )
      this.julgando.add(juizo)
      juizo.finally(() => this.julgando.delete(juizo)).catch(() => {})
    }
  }

  protected async precisaAcordar(e: Execucao, alvo: Agente, autor: Agente, texto: string) {
    const r = await this.provedor(alvo).responde({
      sistema: SISTEMA_JUIZ_DE_ACORDAR,
      leve: true,
      turnos: [{ papel: 'usuario', texto: pedidoDoJuizDeAcordar(alvo, autor, texto) }],
      ferramentas: [],
      modelo: alvo.modelo,
      esforco: 'baixo',
      pasta: pastaDoAgente(this.o.dataDir, alvo.id),
    })
    this.db.atualizaExecucao(e.id, { tokens: r.uso })
    return deveAcordar(r.texto)
  }

  protected cumprePromessa(e: Execucao, agente: Agente, texto: string) {
    const minutos = prometeuVoltar(texto)
    if (minutos === null || this.comVolta.has(e.id) || !e.conversaId) return
    if (this.db.delegacoesDaOrigem(e.id).some((d) => DELEGACAO_ABERTA.includes(d.estado))) return
    const trecho = texto.replace(/\s+/g, ' ').slice(0, 300)
    const r = this.db.criaRotina({
      workspaceId: e.workspaceId,
      agenteId: agente.id,
      nome: tradutorNucleo(this.idiomaDe(agente)).t('desfecho.retornoNome', { trecho: trecho.slice(0, 60) }),
      quando: 'once',
      instrucao: `You had said: "${trecho}". Check how it is now and report what changed. If nothing has changed since your last message, answer only ${SILENCIO}: a repeated status helps nobody.${daTarefa(this.db, e.tarefaId)}`,
      conversaId: e.conversaId,
      proximaEm: agora() + minutos * 60_000,
    })
    this.comVolta.add(e.id)
    this.avisa(e.workspaceId, { tipo: 'rotina', rotina: r })
    this.db.registra({
      workspaceId: e.workspaceId,
      tipo: 'agente.retorno_marcado',
      atorTipo: 'sistema',
      atorId: null,
      resumo: tradutorNucleo(this.idiomaDe(agente)).t('desfecho.retornoMarcado', {
        nome: agente.nome,
        minutos,
      }),
      dados: { execucaoId: e.id, rotinaId: r.id },
    })
  }

  protected conclui(e: Execucao, agente: Agente, texto: string, passos: Passo[], partes: Parte[]) {
    const comPassos: Parte[] = passos.length ? [{ tipo: 'passos', itens: passos }, ...partes] : partes
    const semPessoa = this.semPessoa(e)
    const limpo = texto.replaceAll(SILENCIO, '').trim()
    const reagiu =
      e.conversaId && !limpo && !partes.length && texto.includes(SILENCIO)
        ? this.db.agenteReagiuDesde(agente.id, e.conversaId as Id, e.criadoEm)
        : false
    const calado =
      reagiu ||
      ((Boolean(e.rotinaId) || semPessoa) && texto.includes(SILENCIO) && !partes.length) ||
      (semPessoa && !partes.length && this.repete(e, agente, limpo)) ||
      ((Boolean(e.rotinaId) || semPessoa) && !partes.length && this.statusDeNovo(e, agente, limpo))
    const vazia = !limpo && !partes.length
    const m = calado || vazia ? null : this.posta(e, agente, limpo, comPassos)
    if (m) this.acordaMarcados(e, agente, m)
    if (!calado) this.cumprePromessa(e, agente, limpo)
    this.estado(e.workspaceId, agente.id, 'respondeu')
    this.fechaDelegacao(e, 'completed', texto)
    this.talvezResuma(e, agente).catch((erro) =>
      console.error(rotuloMotor(e.id, 'resumo'), descreveErro(erro)),
    )
    if (e.tarefaId) this.segueTarefa(e, agente, texto)
    if (e.rotinaId) {
      const r = this.db.atualizaRotina(e.rotinaId, { ultimoEstado: 'ready' })
      if (r) this.avisa(e.workspaceId, { tipo: 'rotina', rotina: r })
    }
  }

  protected esperaAlguem(e: Execucao) {
    if (this.comVolta.has(e.id)) return true
    if (this.db.aprovacoesDaExecucao(e.id).some((a) => a.estado === 'pending')) return true
    return this.db.delegacoesDaOrigem(e.id).some((d) => DELEGACAO_ABERTA.includes(d.estado))
  }

  protected segueTarefa(e: Execucao, agente: Agente, resposta = '') {
    const t = this.db.tarefa(e.tarefaId as Id)
    if (!t) return
    const abertos = t.plano.filter((i) => !i.feito)
    if (!abertos.length && t.plano.length >= 2) {
      this.avaliaTarefa(e, agente, resposta).catch((erro) => {
        console.error(rotuloMotor(e.id, 'evaluation'), descreveErro(erro))
        this.paraRevisao(e.workspaceId, t.id)
      })
      return
    }
    const emSegundoPlano = this.db
      .trabalhosDoAgente(agente.id, 20)
      .some(
        (x) => x.id !== e.id && x.tarefaId === t.id && ['queued', 'running', 'waiting'].includes(x.estado),
      )
    if (emSegundoPlano && abertos.length) {
      if (t.estado !== 'doing') {
        const x = this.db.atualizaTarefa(t.id, { estado: 'doing' })
        if (x) this.avisa(e.workspaceId, { tipo: 'tarefa', tarefa: x })
      }
      return
    }
    const espera = this.esperaAlguem(e)
    const marca = `${t.plano.filter((i) => i.feito).length}|${t.progresso.length}|${t.provas.length}`
    const parado = this.marcaDaVolta.get(t.id) === marca
    if ((abertos.length || !t.plano.length) && (espera || (parado && abertos.length))) {
      this.marcaDaVolta.delete(t.id)
      const x = this.db.atualizaTarefa(t.id, { estado: 'doing' })
      if (x) this.avisa(e.workspaceId, { tipo: 'tarefa', tarefa: x })
      if (parado && !espera) {
        const c = this.db.comentaTarefa(t.id, {
          autorTipo: 'agente',
          autorId: agente.id,
          texto: tradutorNucleo(this.idiomaDe(agente)).t('desfecho.voltouSemAvancar', {
            resposta:
              resposta.replace(/\s+/g, ' ').slice(0, 400) ||
              tradutorNucleo(this.idiomaDe(agente)).t('desfecho.vazia'),
          }),
        })
        if (c) this.avisa(e.workspaceId, { tipo: 'tarefa', tarefa: c })
      }
      return
    }
    if (t.continuar && abertos.length && t.voltas < MAX_VOLTAS_TAREFA && !agente.pausado) {
      this.marcaDaVolta.set(t.id, marca)
      const x = this.db.atualizaTarefa(t.id, { voltas: t.voltas + 1, estado: 'doing' })
      if (x) this.avisa(e.workspaceId, { tipo: 'tarefa', tarefa: x })
      const proximo = abertos[0] as ItemPlano
      this.recebe({
        workspaceId: e.workspaceId,
        agenteId: agente.id,
        tipo: 'continue',
        chave: `continuar:${t.id}:${t.voltas + 1}`,
        conversaId: e.conversaId,
        tarefaId: t.id,
        pessoaId: e.pessoaId,
        texto: `Task #${t.numero}: ${t.titulo}\n\nContinue from where you stopped. Next item: ${proximo.id}. ${proximo.texto}`,
        titulo: t.titulo,
      })
      return
    }
    this.paraRevisao(e.workspaceId, t.id)
  }

  protected paraRevisao(ws: Id, tarefaId: Id) {
    const x = this.db.atualizaTarefa(tarefaId, { estado: 'review' })
    if (x) this.avisa(ws, { tipo: 'tarefa', tarefa: x })
  }

  protected continuaTarefa(e: Execucao, agente: Agente, tarefaId: Id, extra = '') {
    const t = this.db.tarefa(tarefaId)
    const proximo = t?.plano.find((i) => !i.feito)
    if (!t || !proximo) return
    const x = this.db.atualizaTarefa(t.id, { voltas: t.voltas + 1, estado: 'doing' })
    if (x) this.avisa(e.workspaceId, { tipo: 'tarefa', tarefa: x })
    this.recebe({
      workspaceId: e.workspaceId,
      agenteId: agente.id,
      tipo: 'continue',
      chave: `continuar:${t.id}:${t.voltas + 1}`,
      conversaId: e.conversaId,
      tarefaId: t.id,
      pessoaId: e.pessoaId,
      texto: `Task #${t.numero}: ${t.titulo}\n\n${extra}Continue from where you stopped. Next item: ${proximo.id}. ${proximo.texto}`,
      titulo: t.titulo,
    })
  }

  protected async avaliaTarefa(e: Execucao, agente: Agente, resposta: string) {
    const t = this.db.tarefa(e.tarefaId as Id)
    if (!t) return
    let texto = 'APPROVED: no model to evaluate'
    if (agente.provedor !== 'demo') {
      const r = await this.provedor(agente).responde({
        sistema: SISTEMA_AVALIADOR,
        leve: true,
        turnos: [{ papel: 'usuario', texto: pedidoAvaliacao({ ...t, resposta }) }],
        ferramentas: [],
        modelo: agente.modelo,
        esforco: 'medio',
        pasta: pastaDoAgente(this.o.dataDir, agente.id),
      })
      this.db.atualizaExecucao(e.id, { tokens: r.uso })
      texto = r.texto
    }
    const a = leAvaliacao(
      texto,
      t.plano.map((i) => i.id),
    )
    const tr = tradutorNucleo(this.idiomaDe(agente))
    const comenta = (msg: string) => {
      const x = this.db.comentaTarefa(t.id, { autorTipo: 'agente', autorId: agente.id, texto: msg })
      if (x) this.avisa(e.workspaceId, { tipo: 'tarefa', tarefa: x })
    }
    if (!a.aprovado && t.continuar && t.voltas < MAX_VOLTAS_TAREFA && !agente.pausado) {
      const plano = t.plano.map((i) =>
        a.refazer.includes(i.id) ? { ...i, feito: false, verificacao: '' } : i,
      )
      this.db.atualizaTarefa(t.id, { plano })
      comenta(tr.t('desfecho.avaliacaoRefazer', { itens: a.refazer.join(', '), motivo: a.motivo }))
      this.continuaTarefa(e, agente, t.id, `The evaluation asked to redo: ${a.motivo}\n\n`)
      return
    }
    comenta(
      a.aprovado
        ? tr.t('desfecho.avaliacaoAprovado', {
            motivo: a.motivo || tr.t('desfecho.avaliacaoTudoConferido'),
          })
        : tr.t('desfecho.avaliacaoMotivo', { motivo: a.motivo }),
    )
    this.paraRevisao(e.workspaceId, t.id)
  }
}
