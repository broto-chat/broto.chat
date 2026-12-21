import type { Banco } from '@broto/db'
import { TabelaZeladoria } from '@broto/db/zeladoria'
import {
  type AchadoZeladoria,
  type Agente,
  type DecisaoZeladoria,
  discoApertado,
  espacoLegivel,
  GRUPO_ZELADORIA,
  type Id,
  type MedicaoPasta,
  OPCOES_ZELADORIA,
  saudeDo,
  sugereNomes,
  type Tarefa,
  type Workspace,
  ZELADORIA_PADRAO,
} from '@broto/tipos'
import {
  ADIAMENTO_MS,
  ARQUIVADO_HA_MS,
  ARRUMAR_A_CADA_MS,
  AVISO_DE_DISCO_MS,
  AVISO_DO_CEREBRO_MS,
  COMANDO_APAGAR_PASTA,
  type CopiaNaPasta,
  CUTUCADAS_POR_VOLTA,
  comandoGuardarERemover,
  comandoRemover,
  destinoDaCopia,
  FOLGA_CONTINUAR_MS,
  leArrumacao,
  leCopias,
  leEspaco,
  MANTER_PASTA_MS,
  MEDIR_A_CADA_MS,
  PRAZO_DO_AGENTE_MS,
  pedidoAoZelador,
  prefixoDaCopia,
  problemaDaTarefa,
  RESOLVIDO_ESQUECE_MS,
  ROTEIRO_ARRUMA,
  ROTEIRO_COPIAS,
  ROTEIRO_ESPACO,
  recadoCopia,
  recadoTarefa,
  ZELAR_A_CADA_MS,
} from './zeladoria'
import {
  candidatasASubstituta,
  leJulgamento,
  pedidoDeJulgamento,
  RESUMO_A_CADA_MS,
  resumoDaSemana,
  SISTEMA_SUBSTITUIDA,
} from './zeladoriaSemana'

type NovoEvento = Parameters<Banco['criaEvento']>[0]

export interface DepsZeladoria {
  db: Banco
  recebe: (d: NovoEvento) => unknown
  direta: (workspaceId: Id, pessoaId: Id, agente: Agente) => { id: Id }
  roda: (agente: Agente, comando: string) => Promise<{ codigo: number; saida: string } | null>
  posta: (conversaId: Id, agente: Agente, texto: string) => void
  julga?: (agente: Agente, sistema: string, texto: string) => Promise<string>
  agora?: () => number
}

export interface ResumoZeladoria {
  removidas: string[]
  guardadas: string[]
  cutucados: number
  perguntados: number
  resolvidos: number
  medidas: number
  avisos: number
  apagadas: string[]
  ramos: string[]
  clones: { pasta: string; kb: number }[]
}

type Pergunta = string | (() => Promise<string>)

const NOME_DO_ZELADOR = 'Zeca'

const INSTRUCOES_ZELADOR =
  'Você cuida da organização do time. A zeladoria do broto limpa sozinha o que não perde nada e te chama quando uma pessoa precisa decidir se um trabalho parado continua, para ou fica para depois. ' +
  'Pergunte exatamente como o pedido manda, com perguntar, e aplique a resposta com decidir_zeladoria. Não decida no lugar da pessoa e não faça outro trabalho.'

export class Zeladoria {
  private ultima = new Map<Id, number>()
  private arrumado = new Map<string, number>()
  private rodando = false
  private readonly achados: TabelaZeladoria

  constructor(private d: DepsZeladoria) {
    this.achados = new TabelaZeladoria(d.db)
  }

  private get agora() {
    return (this.d.agora ?? Date.now)()
  }

  async volta() {
    if (this.rodando) return
    this.rodando = true
    try {
      for (const ws of this.d.db.todosWorkspaces()) {
        const t = this.agora
        if (t - (this.ultima.get(ws.id) ?? 0) < ZELAR_A_CADA_MS) continue
        this.ultima.set(ws.id, t)
        await this.zela(ws.id)
      }
    } finally {
      this.rodando = false
    }
  }

  async zela(workspaceId: Id): Promise<ResumoZeladoria | null> {
    const ws = this.d.db.workspace(workspaceId)
    if (!ws) return null
    const ajustes = ws.ajustes.zeladoria ?? ZELADORIA_PADRAO
    if (!ajustes.ligada) return null
    const zelador = this.garanteZelador(ws)
    if (zelador === 'desligada') return null
    const r: ResumoZeladoria = {
      removidas: [],
      guardadas: [],
      cutucados: 0,
      perguntados: 0,
      resolvidos: 0,
      medidas: 0,
      avisos: 0,
      apagadas: [],
      ramos: [],
      clones: [],
    }
    await this.zelaTarefas(ws, zelador, r)
    for (const agente of this.d.db.agentes(ws.id)) {
      if ((agente.acessos.comandos ?? 'nenhum') === 'nenhum') continue
      await this.zelaCopias(ws, agente, zelador, r)
    }
    await this.arruma(ws, r)
    for (const agente of this.d.db.agentes(ws.id, true)) await this.mede(ws, agente, r)
    this.zelaDisco(ws, zelador, r)
    this.zelaCerebro(ws, zelador, r)
    await this.zelaArquivados(ws, zelador, r)
    this.resumeSemana(ws, zelador)
    this.achados.esqueceResolvidos(ws.id, this.agora - RESOLVIDO_ESQUECE_MS)
    this.achados.esqueceMedicoesSemAgente(ws.id)
    if (r.apagadas.length)
      this.d.db.registra({
        workspaceId: ws.id,
        tipo: 'zeladoria.pasta_apagada',
        atorTipo: 'sistema',
        atorId: null,
        resumo: `A zeladoria apagou a pasta de ${r.apagadas.join(', ')}, como decidido`,
        dados: { agentes: r.apagadas },
      })
    const limpou = [
      r.removidas.length + r.guardadas.length
        ? `${r.removidas.length + r.guardadas.length} cópia(s) de trabalho`
        : '',
      r.ramos.length ? `${r.ramos.length} ramo(s) já no remoto` : '',
      r.clones.length
        ? `${r.clones.length} clone(s) sem uso (${espacoLegivel(r.clones.reduce((t, c) => t + c.kb, 0))})`
        : '',
    ].filter(Boolean)
    if (limpou.length)
      this.d.db.registra({
        workspaceId: ws.id,
        tipo: 'zeladoria.limpeza',
        atorTipo: 'sistema',
        atorId: null,
        resumo: `A zeladoria limpou ${limpou.join(', ')}`,
        dados: { removidas: r.removidas, guardadas: r.guardadas, ramos: r.ramos, clones: r.clones },
      })
    return r
  }

  private garanteZelador(ws: Workspace): Agente | null | 'desligada' {
    const ajustes = ws.ajustes.zeladoria ?? ZELADORIA_PADRAO
    if (ajustes.agenteId) {
      const a = this.d.db.agente(ajustes.agenteId)
      if (a && !a.arquivado) return a
      if (a?.arquivado) {
        this.d.db.atualizaWorkspace(ws.id, { ajustes: { zeladoria: { ligada: false, agenteId: null } } })
        return 'desligada'
      }
    }
    const principal = ws.ajustes.principalId ? this.d.db.agente(ws.ajustes.principalId) : null
    const responsavel =
      principal?.responsavelId ?? this.d.db.membros(ws.id).find((m) => m.cargo === 'dono')?.id
    if (!principal || !responsavel) return null
    const usados = this.d.db.agentes(ws.id, true).map((a) => a.nome)
    const nome = usados.some((u) => u.toLowerCase() === NOME_DO_ZELADOR.toLowerCase())
      ? (sugereNomes(usados, 1)[0] ?? null)
      : NOME_DO_ZELADOR
    if (!nome) return null
    const zelador = this.d.db.criaAgente(ws.id, {
      nome,
      funcao: 'Zeladoria',
      cor: 'turquoise',
      instrucoes: INSTRUCOES_ZELADOR,
      provedor: principal.provedor,
      modelo: principal.modelo,
      esforco: 'baixo',
      responsavelId: responsavel,
      acessos: {
        conversas: 'escrever',
        tarefas: 'escrever',
        arquivos: 'nenhum',
        web: 'nenhum',
        computador: 'nenhum',
        memoria: 'nenhum',
        cofre: 'nenhum',
        wiki: 'nenhum',
        [GRUPO_ZELADORIA]: 'escrever',
      },
    })
    this.d.db.atualizaWorkspace(ws.id, { ajustes: { zeladoria: { ligada: true, agenteId: zelador.id } } })
    this.d.db.registra({
      workspaceId: ws.id,
      tipo: 'zeladoria.zelador',
      atorTipo: 'sistema',
      atorId: null,
      resumo: `${nome} entrou no time para cuidar da organização`,
      dados: { agenteId: zelador.id, em: this.agora },
    })
    return zelador
  }

  private async zelaTarefas(ws: Workspace, zelador: Agente | null, r: ResumoZeladoria) {
    const t0 = this.agora
    const tarefas = this.d.db.tarefas(ws.id)
    const existem = new Set(tarefas.map((t) => t.id))
    for (const a of this.achados.abertos(ws.id))
      if (a.tarefaId && a.tipo !== 'copia_pendente' && !existem.has(a.tarefaId)) {
        this.achados.muda(a.id, { estado: 'resolvido' })
        r.resolvidos++
      }
    const cutucados = new Set<Id>()
    for (const t of tarefas) {
      const chave = `tarefa:${t.id}`
      const problema = problemaDaTarefa(t, this.achados.execucoesDaTarefa(t.id), t0)
      const antes = this.achados.porChave(ws.id, chave)
      if (!problema) {
        if (antes && antes.estado !== 'resolvido' && !this.segueEsperando(antes, t)) {
          this.achados.muda(antes.id, { estado: 'resolvido' })
          r.resolvidos++
        }
        continue
      }
      const achado =
        antes && antes.estado !== 'resolvido'
          ? antes
          : this.achados.abre({
              workspaceId: ws.id,
              tipo: problema.tipo,
              chave,
              tarefaId: t.id,
              agenteId: t.agenteId,
              pasta: null,
              motivo: problema.motivo,
            })
      const agente = t.agenteId ? this.d.db.agente(t.agenteId) : null
      const podeCutucar =
        problema.tipo === 'tarefa_parada' && agente && !agente.pausado && !agente.arquivado ? agente : null
      if (
        podeCutucar &&
        this.vaiCutucar(achado, t0) &&
        (cutucados.size >= CUTUCADAS_POR_VOLTA || cutucados.has(podeCutucar.id))
      )
        continue
      await this.avanca(achado, problema.motivo, zelador, r, {
        cutuca: podeCutucar
          ? () => {
              cutucados.add(podeCutucar.id)
              this.d.recebe({
                workspaceId: ws.id,
                agenteId: podeCutucar.id,
                tipo: 'tarefa',
                chave: `zeladoria:${achado.id}:${t0}`,
                tarefaId: t.id,
                conversaId: t.conversaId,
                pessoaId: t.criadaPor,
                texto: recadoTarefa(t, problema.motivo),
                titulo: t.titulo.slice(0, 80),
              })
            }
          : null,
        pessoa: () => t.criadaPor ?? agente?.responsavelId ?? zelador?.responsavelId ?? null,
        pergunta: () => this.perguntaDaTarefa(t, tarefas, problema.motivo, zelador),
      })
    }
  }

  private resumeSemana(ws: Workspace, zelador: Agente | null) {
    const quando = (e: { criadoEm: number; dados: Record<string, unknown> } | undefined) =>
      e ? (typeof e.dados.em === 'number' ? e.dados.em : e.criadoEm) : undefined
    const inicio =
      quando(this.d.db.eventos(ws.id, 1, { tipo: 'zeladoria.resumo' })[0]) ??
      quando(this.d.db.eventos(ws.id, 1, { tipo: 'zeladoria.zelador' })[0])
    if (!inicio || this.agora - inicio < RESUMO_A_CADA_MS) return
    const texto = resumoDaSemana(
      this.d.db.eventos(ws.id, 500, { tipo: 'zeladoria.', desde: inicio }),
      this.achados.abertos(ws.id),
    )
    const pessoa = this.destinatario(ws, zelador)
    if (!texto || !zelador || !pessoa) return
    this.d.posta(this.d.direta(ws.id, pessoa, zelador).id, zelador, texto)
    this.d.db.registra({
      workspaceId: ws.id,
      tipo: 'zeladoria.resumo',
      atorTipo: 'agente',
      atorId: zelador.id,
      resumo: `${zelador.nome} mandou o resumo da semana`,
      dados: { pessoaId: pessoa, em: this.agora },
    })
  }

  private async perguntaDaTarefa(t: Tarefa, tarefas: Tarefa[], motivo: string, zelador: Agente | null) {
    const base = `A tarefa #${t.numero} (${t.titulo.slice(0, 80)}) ${motivo}.`
    const candidatas = candidatasASubstituta(t, tarefas, this.agora)
    if (!zelador || !this.d.julga || zelador.provedor === 'demo' || !candidatas.length)
      return `${base} O que faço com ela?`
    const resposta = await this.d
      .julga(zelador, SISTEMA_SUBSTITUIDA, pedidoDeJulgamento(t, candidatas))
      .catch(() => '')
    const j = leJulgamento(
      resposta,
      candidatas.map((c) => c.numero),
    )
    const outra = j ? candidatas.find((c) => c.numero === j.substituidaPor) : null
    if (!j || !outra) return `${base} O que faço com ela?`
    return `${base} Parece que a #${outra.numero} (${outra.titulo.slice(0, 80)}) tomou o lugar dela${
      j.porque ? `: ${j.porque.replace(/\.$/, '')}` : ''
    }. Se for isso, descontinuar tira esta do quadro. O que faço com ela?`
  }

  private async zelaCopias(ws: Workspace, agente: Agente, zelador: Agente | null, r: ResumoZeladoria) {
    const lista = await this.d.roda(agente, ROTEIRO_COPIAS).catch(() => null)
    if (!lista || lista.codigo !== 0) return
    const copias = leCopias(lista.saida)
    const vistas = new Set(copias.map((c) => `copia:${agente.id}:${c.pasta}`))
    for (const a of this.achados.abertos(ws.id))
      if (a.tipo === 'copia_pendente' && a.agenteId === agente.id && !vistas.has(a.chave)) {
        this.achados.muda(a.id, { estado: 'resolvido' })
        r.resolvidos++
      }
    const t0 = this.agora
    for (const c of copias) {
      const chave = `copia:${agente.id}:${c.pasta}`
      const exec = this.achados.execucaoPorPrefixo(agente.id, prefixoDaCopia(c.pasta))
      const tarefa = exec?.tarefaId ? this.d.db.tarefa(exec.tarefaId) : null
      const antes = this.achados.porChave(ws.id, chave)
      const destino = destinoDaCopia(c, exec, tarefa, t0)
      const descontinuada =
        (antes?.decisao === 'descontinuar' && antes.estado !== 'resolvido') ||
        (tarefa ? this.achados.porChave(ws.id, `tarefa:${tarefa.id}`)?.decisao === 'descontinuar' : false)
      if (destino !== 'manter' && descontinuada && c.git) {
        if (await this.limpa(agente, c, true)) {
          r.guardadas.push(c.pasta)
          if (antes) this.achados.muda(antes.id, { estado: 'resolvido' })
        }
        continue
      }
      if (destino === 'guardar') {
        if (await this.limpa(agente, c, true)) {
          r.guardadas.push(c.pasta)
          if (antes && antes.estado !== 'resolvido') this.achados.muda(antes.id, { estado: 'resolvido' })
        }
        continue
      }
      if (destino === 'remover') {
        if (await this.limpa(agente, c, false)) {
          r.removidas.push(c.pasta)
          if (antes && antes.estado !== 'resolvido') this.achados.muda(antes.id, { estado: 'resolvido' })
        }
        continue
      }
      if (destino === 'manter') {
        if (antes && antes.estado !== 'resolvido') {
          this.achados.muda(antes.id, { estado: 'resolvido' })
          r.resolvidos++
        }
        continue
      }
      const motivo = recadoCopia(c).split('\n')[0] as string
      const achado =
        antes && antes.estado !== 'resolvido'
          ? antes
          : this.achados.abre({
              workspaceId: ws.id,
              tipo: 'copia_pendente',
              chave,
              tarefaId: tarefa?.id ?? null,
              agenteId: agente.id,
              pasta: c.pasta,
              motivo,
            })
      await this.avanca(achado, motivo, zelador, r, {
        cutuca:
          !agente.pausado && !agente.arquivado
            ? () =>
                this.d.recebe({
                  workspaceId: ws.id,
                  agenteId: agente.id,
                  tipo: 'rotina',
                  chave: `zeladoria:${achado.id}:${t0}`,
                  texto: recadoCopia(c),
                  titulo: `Zeladoria: ${c.pasta}`.slice(0, 80),
                })
            : null,
        pessoa: () => agente.responsavelId ?? zelador?.responsavelId ?? null,
        pergunta: `A cópia ${c.pasta} de ${agente.nome} tem trabalho não salvo de um trabalho que acabou${
          tarefa ? ` (tarefa #${tarefa.numero})` : ''
        }. Continuar pede para ${agente.nome} salvar; descontinuar guarda tudo num commit no ramo local e tira a pasta. O que faço?`,
      })
    }
  }

  private async arruma(ws: Workspace, r: ResumoZeladoria) {
    const porDisco = new Map<string, Agente>()
    for (const a of this.d.db.agentes(ws.id))
      if ((a.acessos.comandos ?? 'nenhum') !== 'nenhum' && !porDisco.has(a.maquinaId ?? 'servidor'))
        porDisco.set(a.maquinaId ?? 'servidor', a)
    for (const [disco, agente] of porDisco) {
      if (this.agora - (this.arrumado.get(disco) ?? 0) < ARRUMAR_A_CADA_MS) continue
      const saida = await this.d.roda(agente, ROTEIRO_ARRUMA).catch(() => null)
      if (!saida || saida.codigo !== 0) continue
      this.arrumado.set(disco, this.agora)
      const a = leArrumacao(saida.saida)
      r.ramos.push(...a.ramos)
      r.clones.push(...a.clones)
    }
  }

  private async mede(ws: Workspace, agente: Agente, r: ResumoZeladoria) {
    const antes = this.achados.medicao(agente.id)
    if (antes && this.agora - antes.medidoEm < MEDIR_A_CADA_MS) return
    const saida = await this.d.roda(agente, ROTEIRO_ESPACO).catch(() => null)
    const espaco = saida?.codigo === 0 ? leEspaco(saida.saida) : null
    if (!espaco) return
    this.achados.guardaMedicao(ws.id, {
      agenteId: agente.id,
      maquinaId: agente.maquinaId,
      ...espaco,
      medidoEm: this.agora,
    })
    r.medidas++
  }

  private destinatario(ws: Workspace, zelador: Agente | null, preferida: Id | null = null) {
    if (!zelador) return null
    const membros = new Set(this.d.db.membros(ws.id).map((m) => m.id))
    return [preferida, zelador.responsavelId].find((p): p is Id => Boolean(p && membros.has(p))) ?? null
  }

  private aviso(
    ws: Workspace,
    zelador: Agente | null,
    a: AchadoZeladoria,
    texto: string,
    intervalo: number,
    r: ResumoZeladoria,
  ) {
    const t0 = this.agora
    if (a.estado === 'cutucado' && (a.ate ?? 0) > t0) return
    const pessoa = this.destinatario(ws, zelador)
    if (!zelador || !pessoa) return
    this.d.posta(this.d.direta(ws.id, pessoa, zelador).id, zelador, texto)
    this.achados.muda(a.id, { estado: 'cutucado', ate: t0 + intervalo })
    r.avisos++
  }

  private resolve(ws: Workspace, chave: string, r: ResumoZeladoria) {
    const a = this.achados.porChave(ws.id, chave)
    if (!a || a.estado === 'resolvido') return
    this.achados.muda(a.id, { estado: 'resolvido' })
    r.resolvidos++
  }

  private abreOuSegue(
    ws: Workspace,
    chave: string,
    d: Pick<AchadoZeladoria, 'tipo' | 'agenteId' | 'motivo'>,
  ) {
    const antes = this.achados.porChave(ws.id, chave)
    if (antes && antes.estado !== 'resolvido') return antes
    return this.achados.abre({ workspaceId: ws.id, chave, tarefaId: null, pasta: null, ...d })
  }

  private zelaDisco(ws: Workspace, zelador: Agente | null, r: ResumoZeladoria) {
    const agentes = new Map(this.d.db.agentes(ws.id, true).map((a) => [a.id, a]))
    const porDisco = new Map<string, MedicaoPasta[]>()
    for (const m of this.achados.medicoes(ws.id)) {
      const k = m.maquinaId ?? 'servidor'
      porDisco.set(k, [...(porDisco.get(k) ?? []), m])
    }
    for (const [disco, medidas] of porDisco) {
      const chave = `disco:${disco}`
      const recente = medidas.reduce((x, y) => (y.medidoEm > x.medidoEm ? y : x))
      if (!discoApertado(recente)) {
        this.resolve(ws, chave, r)
        continue
      }
      const nome = disco === 'servidor' ? 'este servidor' : (this.d.db.maquina(disco)?.nome ?? 'uma máquina')
      const maiores = [...medidas]
        .sort((x, y) => y.pastaKb - x.pastaKb)
        .slice(0, 3)
        .map(
          (m) =>
            `${agentes.get(m.agenteId)?.nome ?? 'um agente'}, ${espacoLegivel(m.pastaKb)}${
              m.trabalhosKb ? ` (${espacoLegivel(m.trabalhosKb)} em cópias de trabalho)` : ''
            }`,
        )
      const compartilhada = Math.max(...medidas.map((m) => m.compartilhadaKb))
      const pct = Math.round((recente.livreKb / recente.totalKb) * 100)
      const motivo = `o disco de ${nome} está com ${espacoLegivel(recente.livreKb)} livres (${pct}%)`
      const a = this.abreOuSegue(ws, chave, { tipo: 'disco_apertado', agenteId: null, motivo })
      this.aviso(
        ws,
        zelador,
        a,
        [
          `O disco de ${nome} está com ${espacoLegivel(recente.livreKb)} livres (${pct}%).`,
          `O que mais ocupa: ${maiores.join('; ')}${compartilhada ? `; a pasta compartilhada, ${espacoLegivel(compartilhada)}` : ''}.`,
          'As cópias que não perdem nada eu já limpo sozinho. O resto está em Trabalho › Organização.',
        ].join('\n'),
        AVISO_DE_DISCO_MS,
        r,
      )
    }
  }

  private zelaCerebro(ws: Workspace, zelador: Agente | null, r: ResumoZeladoria) {
    const saude = saudeDo(this.d.db.paginas(ws.id), ws.ajustes.cerebro, this.agora)
    const partes = [
      saude.vencidas.length ? `${saude.vencidas.length} nota(s) vencida(s)` : '',
      saude.quebrados.length ? `${saude.quebrados.length} ligação(ões) quebrada(s)` : '',
      saude.vazias.length ? `${saude.vazias.length} nota(s) vazia(s)` : '',
    ].filter(Boolean)
    if (!partes.length) return this.resolve(ws, 'cerebro', r)
    const motivo = `o cérebro do time tem ${partes.join(', ')}`
    const a = this.abreOuSegue(ws, 'cerebro', { tipo: 'cerebro', agenteId: null, motivo })
    this.aviso(
      ws,
      zelador,
      a,
      `O cérebro do time precisa de uma revisão: ${partes.join(', ')}. Em Biblioteca › Cérebro do time, a saúde mostra quais são; "ainda vale" renova uma nota sem reescrever.`,
      AVISO_DO_CEREBRO_MS,
      r,
    )
  }

  private async zelaArquivados(ws: Workspace, zelador: Agente | null, r: ResumoZeladoria) {
    const t0 = this.agora
    for (const agente of this.d.db.agentes(ws.id, true)) {
      const chave = `pasta:${agente.id}`
      const medida = this.achados.medicao(agente.id)
      const parado = agente.arquivado && t0 - agente.estadoDesde >= ARQUIVADO_HA_MS
      if (!parado || !medida || medida.pastaKb < 1024) {
        this.resolve(ws, chave, r)
        continue
      }
      const antes = this.achados.porChave(ws.id, chave)
      if (antes?.decisao === 'descontinuar' && antes.estado === 'perguntado') {
        const feito = await this.d.roda(agente, COMANDO_APAGAR_PASTA).catch(() => null)
        if (feito?.codigo === 0) {
          this.achados.esqueceMedicao(agente.id)
          this.achados.muda(antes.id, { estado: 'resolvido' })
          r.apagadas.push(agente.nome)
        }
        continue
      }
      const dias = Math.round((t0 - agente.estadoDesde) / (24 * 60 * 60_000))
      const motivo = `${agente.nome} foi arquivado há ${dias} dias e a pasta ainda ocupa ${espacoLegivel(medida.pastaKb)}`
      const a = this.abreOuSegue(ws, chave, { tipo: 'pasta_arquivada', agenteId: agente.id, motivo })
      await this.avanca(a, motivo, zelador, r, {
        cutuca: null,
        pessoa: () => agente.responsavelId,
        pergunta: `${motivo}. Continuar mantém a pasta; descontinuar apaga os arquivos dele, sem volta. O que faço?`,
      })
    }
  }

  private async limpa(agente: Agente, c: CopiaNaPasta, guardar: boolean) {
    const r = await this.d
      .roda(agente, guardar ? comandoGuardarERemover(c.pasta) : comandoRemover(c.pasta))
      .catch(() => null)
    return r?.codigo === 0
  }

  private segueEsperando(a: AchadoZeladoria, t: Pick<Tarefa, 'estado' | 'arquivada'>) {
    return a.tipo === 'tarefa_parada' && a.estado === 'cutucado' && t.estado === 'fazendo' && !t.arquivada
  }

  private vaiCutucar(a: AchadoZeladoria, t0: number) {
    return a.estado === 'aberto' || (a.estado === 'adiado' && (a.ate ?? 0) <= t0)
  }

  private async avanca(
    a: AchadoZeladoria,
    motivo: string,
    zelador: Agente | null,
    r: ResumoZeladoria,
    como: { cutuca: (() => void) | null; pessoa: () => Id | null; pergunta: Pergunta },
  ) {
    const t0 = this.agora
    let estado = a.estado
    if (estado === 'adiado' || estado === 'cutucado') {
      if ((a.ate ?? 0) > t0) return
      estado = a.estado === 'adiado' ? 'aberto' : 'perguntado'
      if (estado === 'perguntado') return this.pergunta(a, motivo, zelador, como, r)
    }
    if (estado !== 'aberto') return
    if (a.tipo !== 'tarefa_esquecida' && como.cutuca) {
      como.cutuca()
      this.achados.muda(a.id, { estado: 'cutucado', motivo, ate: t0 + PRAZO_DO_AGENTE_MS })
      r.cutucados++
      return
    }
    await this.pergunta(a, motivo, zelador, como, r)
  }

  private async pergunta(
    a: AchadoZeladoria,
    motivo: string,
    zelador: Agente | null,
    como: { pessoa: () => Id | null; pergunta: Pergunta },
    r: ResumoZeladoria,
  ) {
    if (!zelador || zelador.pausado) return
    const membros = new Set(this.d.db.membros(a.workspaceId).map((m) => m.id))
    const pessoa = [como.pessoa(), zelador.responsavelId].find((p): p is Id => Boolean(p && membros.has(p)))
    if (!pessoa) return
    const texto = typeof como.pergunta === 'string' ? como.pergunta : await como.pergunta()
    const conversa = this.d.direta(a.workspaceId, pessoa, zelador)
    this.d.recebe({
      workspaceId: a.workspaceId,
      agenteId: zelador.id,
      tipo: 'rotina',
      chave: `zeladoria:${a.id}:pergunta:${this.agora}`,
      conversaId: conversa.id,
      pessoaId: pessoa,
      texto: pedidoAoZelador(a.id, texto, OPCOES_ZELADORIA),
      titulo: 'Zeladoria',
    })
    this.achados.muda(a.id, { estado: 'perguntado', motivo, pergunta: texto, ate: null })
    r.perguntados++
  }
}

export function aplicaDecisao(
  d: Pick<DepsZeladoria, 'db' | 'recebe'> & { agora?: number },
  a: AchadoZeladoria,
  decisao: DecisaoZeladoria,
  quem: { pessoaId: Id | null; agenteId: Id },
): string {
  const t0 = d.agora ?? Date.now()
  const achados = new TabelaZeladoria(d.db)
  const tarefa: Tarefa | null = a.tarefaId ? d.db.tarefa(a.tarefaId) : null
  const agente = a.agenteId ? d.db.agente(a.agenteId) : null
  const nomePessoa = quem.pessoaId ? (d.db.pessoa(quem.pessoaId)?.nome ?? 'uma pessoa') : 'uma pessoa'
  d.db.registra({
    workspaceId: a.workspaceId,
    tipo: 'zeladoria.decisao',
    atorTipo: 'agente',
    atorId: quem.agenteId,
    resumo: `${nomePessoa} decidiu ${decisao === 'depois' ? 'deixar para depois' : decisao}: ${a.motivo.slice(0, 120)}`,
    dados: { achadoId: a.id, decisao, pessoaId: quem.pessoaId },
  })
  if (decisao === 'depois') {
    achados.muda(a.id, { estado: 'adiado', decisao, ate: t0 + ADIAMENTO_MS })
    return 'Fica para depois: a zeladoria não volta a perguntar nas próximas 2 semanas.'
  }
  if (decisao === 'continuar' && a.tipo === 'pasta_arquivada') {
    achados.muda(a.id, { estado: 'adiado', decisao, ate: t0 + MANTER_PASTA_MS })
    return 'A pasta fica. A zeladoria volta a perguntar daqui a 90 dias.'
  }
  if (decisao === 'continuar') {
    achados.muda(a.id, { estado: 'cutucado', decisao, ate: t0 + FOLGA_CONTINUAR_MS })
    if (agente && !agente.arquivado)
      d.recebe({
        workspaceId: a.workspaceId,
        agenteId: agente.id,
        tipo: a.tipo === 'copia_pendente' ? 'rotina' : 'tarefa',
        chave: `zeladoria:${a.id}:continuar:${t0}`,
        tarefaId: a.tipo === 'copia_pendente' ? null : (tarefa?.id ?? null),
        conversaId: a.tipo === 'copia_pendente' ? null : (tarefa?.conversaId ?? null),
        pessoaId: quem.pessoaId,
        texto:
          a.tipo === 'copia_pendente'
            ? `${nomePessoa} quer que você salve o trabalho da cópia ${a.pasta}: faça commit e push (ou abra o PR) e depois remova a cópia com remover_copia.`
            : `${nomePessoa} quer que você continue a tarefa #${tarefa?.numero ?? '?'} (${tarefa?.titulo ?? ''}). Retome de onde parou e termine.`,
        titulo: (tarefa?.titulo ?? `Zeladoria: ${a.pasta ?? ''}`).slice(0, 80),
      })
    return agente ? `${agente.nome} recebeu o pedido para continuar.` : 'Marcado para continuar.'
  }
  if (tarefa) {
    d.db.atualizaTarefa(tarefa.id, { arquivada: true })
    d.db.comentaTarefa(tarefa.id, {
      autorTipo: 'agente',
      autorId: quem.agenteId,
      texto: `Descontinuada por decisão de ${nomePessoa}. As cópias de trabalho dela são guardadas num commit no ramo local e saem da pasta.`,
    })
  }
  if (a.tipo === 'pasta_arquivada') {
    achados.muda(a.id, { estado: 'perguntado', decisao })
    return `A pasta de ${agente?.nome ?? 'o agente'} será apagada na próxima passada da zeladoria.`
  }
  if (a.tipo === 'copia_pendente') {
    achados.muda(a.id, { estado: 'perguntado', decisao })
    return `A cópia ${a.pasta} será guardada num commit no ramo local e removida na próxima passada da zeladoria.`
  }
  achados.muda(a.id, { estado: 'resolvido', decisao })
  return tarefa ? `Tarefa #${tarefa.numero} descontinuada e tirada do quadro.` : 'Descontinuado.'
}
