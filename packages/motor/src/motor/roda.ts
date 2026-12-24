import { randomBytes } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, symlinkSync } from 'node:fs'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Banco } from '@broto/db'
import {
  type Agente,
  acessoEfetivo,
  DELEGACAO_ABERTA,
  decide,
  type Execucao,
  ehIrreversivel,
  erroLegivel,
  type Id,
  MAX_BLOQUEIOS,
  MAX_BLOQUEIOS_SEGUIDOS,
  type Parte,
  type Passo,
  type Provedor as ProvedorId,
  redige,
  type Veredito,
} from '@broto/tipos'
import {
  busca,
  definicaoBusca,
  LIMITE_PADRAO,
  liberadasDe,
  registroDaBusca,
  semReferenciasOrfas,
  separa,
  textoDaBusca,
  textoDoIndice,
} from '../buscaFerramentas'
import { tradutorNucleo } from '../catalogos/nucleo'
import { envelope } from '../conteudoDeFora'
import { abrePrPeloApp } from '../contratoProjeto'
import { ErroDeConta, erroContaDaExecucao, logaBruto, mensagemDoErro } from '../erroDeConta'
import { aplicaReducoes } from '../escopo'
import { acaoDe, camadasDe, disponiveis } from '../ferramentas'
import { portaoAntesDoPr } from '../ferramentas/comandos'
import {
  type Contexto,
  DA_MAQUINA,
  escondeSegredos,
  type Ferramenta,
  pastaDoAgente,
} from '../ferramentas/comum'
import { aliviaImagens, type Chamada, type Provedor, type Resultado, type Turno } from '../historico'
import { comLimite } from '../limite'
import { comIndice, ponteSobDemanda } from '../ponteSobDemanda'
import { comRepeticao, POLITICA_PADRAO } from '../repete'
import { agora, quandoNoIdioma, resumoDe, textoDoPedido } from './comum'
import { MotorRotinas } from './rotinas'

export function ligaCompartilhada(comum: string, pasta: string) {
  try {
    mkdirSync(comum, { recursive: true })
    const link = join(pasta, 'compartilhada')
    if (existsSync(link) || lstatOu(link)) return
    symlinkSync(comum, link, process.platform === 'win32' ? 'junction' : 'dir')
  } catch {}
}

const lstatOu = (p: string) => {
  try {
    return lstatSync(p)
  } catch {
    return null
  }
}

const TERMINAL_DO_CLI = ['Bash', 'BashOutput', 'KillShell', 'KillBash']

const ARQUIVOS_DO_CLI = ['Read', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Glob', 'Grep', 'LS']

const voltasDe = (e: Pick<Execucao, 'segundoPlano'>, base: number) =>
  e.segundoPlano ? Math.max(40, base * 3) : base

export const tempoDaResposta = (e: Pick<Execucao, 'segundoPlano'>, base: number) =>
  e.segundoPlano ? Math.max(3 * 60 * 60_000, base) : base

const MAX_TENTATIVAS = 3

const ESPERAS_DE_CONTA = 15

const TEMPORARIO =
  /\b(429|500|502|503|504|529)\b|rate.?limit|overload|timed? ?out|ECONNRESET|ETIMEDOUT|ECONNREFUSED|fetch failed|socket hang up|temporar|unavailable|indispon/i

export abstract class MotorRoda extends MotorRotinas {
  async roda(e: Execucao, sinal?: AbortSignal) {
    const db = this.db
    const doBanco = db.agente(e.agenteId)
    const ws = db.workspace(e.workspaceId)
    if (!doBanco || !ws) {
      db.atualizaExecucao(e.id, { estado: 'failed', erro: tradutorNucleo().t('roda.semAgente') })
      return
    }
    const agente = doBanco.maquinaId ? doBanco : { ...doBanco, maquinaId: await this.maquinaDoTime(ws) }
    const idioma = this.idiomaDaVez(e.pessoaId, agente)
    const tr = tradutorNucleo(idioma)
    const barrado = e.passos.length === 0 ? this.bloqueio(agente, ws, e.pessoaId) : null
    if (barrado) {
      const x = db.atualizaExecucao(e.id, { estado: 'failed', erro: barrado })
      if (x) this.avisa(ws.id, { tipo: 'execucao', execucao: x })
      if (e.conversaId) this.posta(e, agente, '', [{ tipo: 'erro', texto: barrado }])
      return
    }
    if (e.passos.length === 0 && this.adiaSePreciso(e, agente, ws)) return
    const pasta = pastaDoAgente(this.o.dataDir, agente.id)
    await mkdir(pasta, { recursive: true })
    if (!agente.maquinaId) ligaCompartilhada(join(this.o.dataDir, 'compartilhadas', ws.id), pasta)
    await this.trazAnexos(e, pasta, agente.maquinaId)
    const historico = db.historico<Turno>(e.id)
    if (!historico.length)
      historico.push(this.primeiroTurno(e, agente, ws, await this.orcamentoLocal(agente, ws)))
    let passos: Passo[] = [...e.passos]
    const partes: Parte[] = []
    const ctx: Contexto = {
      db,
      agente,
      execucao: e,
      pasta,
      avisa: (a) => this.avisa(ws.id, a),
      partes,
      enfileira: (x) => this.enfileira(x),
      ...(agente.maquinaId && this.o.maquinas
        ? { maquina: { id: agente.maquinaId, central: this.o.maquinas } }
        : {}),
      ...(this.o.cofre ? { cofre: this.o.cofre } : {}),
      ...(this.o.ganchos ? { ganchos: this.o.ganchos } : {}),
      ...(this.o.comandos ? { comandos: this.o.comandos } : {}),
      ...(this.o.comandos ? { comandos: this.o.comandos } : {}),
      processos: this.processos,
      paraTrabalho: (id: Id) => {
        this.para(id)
      },
      ...(this.o.urlPublica ? { urlPublica: this.o.urlPublica } : {}),
    }
    ctx.buscaSimilar
    ctx.buscaSimilar = this.buscaSimilar(agente, ws.id)
    ctx.delega = (p) => this.delega(e, agente, ctx.chamadaId ?? '', p, partes)
    ctx.recebe = (d) => {
      this.recebe(d)
    }
    ctx.direta = (pessoaId, alvo) => this.direta(ws.id, pessoaId, alvo).id
    const salva = (d: Parameters<Banco['atualizaExecucao']>[1]) => {
      const x = db.atualizaExecucao(e.id, { passos, historico: aliviaImagens(historico), ...d })
      if (x) this.avisa(ws.id, { tipo: 'execucao', execucao: x })
      return x
    }
    const passo = (texto: string, estado: Passo['estado'], ferramenta?: string) => {
      passos = [...passos, { texto, estado, em: agora(), ...(ferramenta ? { ferramenta } : {}) }]
      salva({})
    }
    const marcaUltimo = (estado: Passo['estado'], extra: Partial<Passo> = {}) => {
      const ultimo = passos[passos.length - 1]
      if (ultimo) passos = [...passos.slice(0, -1), { ...ultimo, ...extra, estado }]
    }

    const acessoDaVez = e.conversaId
      ? aplicaReducoes(agente, ws.ajustes.principalId ?? null, this.reducoes(e.conversaId, agente.id))
      : {
          ...agente,
          acessos: {
            ...agente.acessos,
            gestao: acessoEfetivo(agente, 'gestao', ws.ajustes.principalId),
          },
        }
    if (!acessoDaVez.maquinaId) delete ctx.maquina
    if (this.o.apps) {
      const apps = this.o.apps
      ctx.credencialGit = () => apps.credencialGit(acessoDaVez)
    }
    const kit = [
      ...disponiveis(acessoDaVez.acessos).filter((f) => acessoDaVez.maquinaId || !DA_MAQUINA.has(f.nome)),
      ...(this.o.apps?.ferramentasPara(acessoDaVez) ?? []),
    ]
    const { carregadas, adiadas } = separa(kit, this.o.limiteFerramentas ?? LIMITE_PADRAO)
    const adiados = new Set(adiadas.map((f) => f.nome))
    const indiceDosApps = adiadas.length ? textoDoIndice(this.o.apps?.indicePara?.(acessoDaVez) ?? []) : ''
    let pelaPonte = false
    const buscas = new Map<string, NonNullable<Passo['busca']>>()
    if (adiadas.length && !passos.some((p) => p.kit)) {
      const n = adiadas.length
      passos = [
        ...passos,
        {
          texto: tr.plural('roda.kitSobDemanda', n),
          estado: 'feito',
          em: agora(),
          kit: { carregadas: carregadas.length + 1, sobDemanda: n },
        },
      ]
    }
    if (adiadas.length) {
      const def = definicaoBusca(adiadas.length)
      kit.push({
        ...def,
        grupo: 'ferramentas',
        nivel: 'ler',
        categoria: 'conhecimento',
        risco: () => 'baixo',
        titulo: (a) => tr.t('roda.procurando', { consulta: String(a.consulta ?? '').slice(0, 60) }),
        deFora: () => 'app tools search',
        executa: async (c, a) => {
          const consulta = String(a.consulta ?? '')
          const achadas = busca(consulta, adiadas, Number(a.limite) || 5)
          if (c.chamadaId)
            buscas.set(
              c.chamadaId,
              registroDaBusca(consulta, achadas, (g) =>
                g.startsWith('app:') ? (db.conexao(g.slice(4))?.nome ?? g.slice(4)) : g,
              ),
            )
          const comoDaPonte = {
            porDespachante: pelaPonte,
            usoDoApp: (g: string) => this.o.apps?.usoDoApp?.(g),
          }
          return { texto: textoDaBusca(achadas, comoDaPonte), referencias: achadas.map((f) => f.nome) }
        },
      })
    }
    const acha = (nome: string) => kit.find((f) => f.nome === nome)
    const nomesDoKit = new Set(kit.map((f) => f.nome))

    const executa = async (c: Chamada): Promise<Resultado & { aguarda?: Id }> => {
      const f = acha(c.nome)
      if (!f) {
        return {
          chamadaId: c.id,
          nome: c.nome,
          conteudo: `You do not have access to the tool ${c.nome}.`,
          erro: true,
        }
      }
      if (abrePrPeloApp(c.nome)) {
        const bloqueio = await portaoAntesDoPr(ctx, c.nome, c.argumentos).catch(() => null)
        if (bloqueio) return { chamadaId: c.id, nome: c.nome, conteudo: bloqueio, erro: true }
      }
      passo(f.titulo(c.argumentos), 'rodando', f.nome)
      this.estado(ws.id, agente.id, 'trabalhando', f.titulo(c.argumentos))
      const ef =
        f.nivel === 'escrever' && f.nome !== 'chamar_agente'
          ? db.comecaEfeito({
              workspaceId: ws.id,
              execucaoId: e.id,
              chamadaId: c.id,
              ferramenta: c.nome,
              argumentos: c.argumentos,
            })
          : null
      try {
        ctx.chamadaId = c.id
        const r = await comLimite(`The tool ${c.nome}`, this.o.tempoFerramentaMs ?? 10 * 60_000, sinal, (s) =>
          f.executa({ ...ctx, sinal: s }, c.argumentos),
        )
        if (['agendar_retorno', 'voltar_quando', 'agendar_rotina_para'].includes(c.nome))
          this.comVolta.add(e.id)
        if (typeof r !== 'string' && r.aguarda) {
          marcaUltimo('esperando')
          return { chamadaId: c.id, nome: c.nome, conteudo: '', aguarda: r.aguarda }
        }
        const registro = buscas.get(c.id)
        marcaUltimo('feito', registro ? { busca: registro } : {})
        const bruto = typeof r === 'string' ? r : r.texto
        const conteudo = f.deFora ? envelope(f.deFora(c.argumentos), bruto) : bruto
        if (ef) db.fechaEfeito(ef.id, 'done', conteudo)
        return typeof r === 'string'
          ? { chamadaId: c.id, nome: c.nome, conteudo }
          : {
              chamadaId: c.id,
              nome: c.nome,
              conteudo,
              ...(r.imagem ? { imagem: r.imagem } : {}),
              ...(r.imagemTipo ? { imagemTipo: r.imagemTipo } : {}),
              ...(r.referencias ? { referencias: r.referencias } : {}),
            }
      } catch (erro) {
        marcaUltimo('falhou')
        const mensagem = redige(
          escondeSegredos(agente.id, erro instanceof Error ? erro.message : String(erro)),
        )
        if (ef) db.fechaEfeito(ef.id, 'failed', mensagem)
        return { chamadaId: c.id, nome: c.nome, conteudo: `Error: ${mensagem}`, erro: true }
      }
    }

    let tokenPonte: string | null = null
    try {
      const fimAntes = historico[historico.length - 1]
      if (fimAntes?.papel === 'assistente' && fimAntes.chamadas.length)
        historico.push({ papel: 'ferramenta', resultados: [] })
      const ultimo = historico[historico.length - 1]
      const anterior = historico[historico.length - 2]
      if (ultimo?.papel === 'ferramenta' && anterior?.papel === 'assistente') {
        const feitos = new Set(ultimo.resultados.map((r) => r.chamadaId))
        const aps = db.aprovacoesDaExecucao(e.id)
        const dels = db.delegacoesDaOrigem(e.id)
        const esperando: Id[] = []
        for (const c of anterior.chamadas.filter((x) => !feitos.has(x.id))) {
          const ap = aps.find((a) => a.chamadaId === c.id)
          const d = dels.find((x) => x.chamadaId === c.id && x.espera)
          if (d) {
            if (DELEGACAO_ABERTA.includes(d.estado)) esperando.push(d.id)
            else ultimo.resultados.push(this.respostaDe(d, c))
          } else if (ap?.estado === 'approved') {
            const r = await executa(c)
            if (r.aguarda) esperando.push(r.aguarda)
            else ultimo.resultados.push(r)
          } else if (ap) {
            passos = [
              ...passos,
              {
                texto: tr.t('roda.recusado', { titulo: acha(c.nome)?.titulo(c.argumentos) ?? c.nome }),
                estado: 'falhou',
                em: agora(),
              },
            ]
            ultimo.resultados.push({
              chamadaId: c.id,
              nome: c.nome,
              conteudo: 'The person declined this action. Do not try again; say what was left missing.',
              erro: true,
            })
          } else {
            const ef = db.efeito(e.id, c.id)
            if (ef?.estado === 'done')
              ultimo.resultados.push({ chamadaId: c.id, nome: c.nome, conteudo: ef.resultado })
            else if (ef?.estado === 'failed')
              ultimo.resultados.push({
                chamadaId: c.id,
                nome: c.nome,
                conteudo: `Error: ${ef.resultado}`,
                erro: true,
              })
            else if (ef)
              ultimo.resultados.push({
                chamadaId: c.id,
                nome: c.nome,
                conteudo:
                  'This action was interrupted by a restart midway. It may have taken effect: check before repeating.',
                erro: true,
              })
            else {
              const r = await executa(c)
              if (r.aguarda) esperando.push(r.aguarda)
              else ultimo.resultados.push(r)
            }
          }
        }
        if (esperando.length) {
          if (partes.length) this.posta(e, agente, '', partes.splice(0))
          salva({ estado: 'waiting' })
          this.estado(ws.id, agente.id, 'trabalhando', this.esperandoQuem(esperando, idioma))
          this.retomaSePronta(e.id)
          return
        }
      }

      let cerebro: Agente = agente
      let provedor: Provedor
      let trocou = false
      const reservas: { provedor: ProvedorId; modelo: string; contaId: string | null }[] = agente
        .modeloReserva?.length
        ? agente.modeloReserva.map((r) => ({ ...r, contaId: r.contaId ?? null }))
        : agente.reserva
          ? [{ ...agente.reserva, contaId: null }]
          : []
      let contaUsada: Id | null = e.contaId ?? null
      const usouConta = (id: Id) => {
        if (id === contaUsada) return
        const antes = contaUsada ? db.contaIa(contaUsada)?.apelido : null
        contaUsada = id
        db.atualizaExecucao(e.id, { contaId: id })
        const nova = db.contaIa(id)?.apelido
        if (antes && nova) passo(tr.t('roda.trocouConta', { nova, antes }), 'feito')
      }
      const trocaParaReserva = (erro: Error) => {
        if (trocou || !reservas.length || agente.politicaTroca === 'nunca') throw erro
        const local = (p: string) => p === 'ollama' || p === 'demo'
        const soLocal = agente.provedor === 'ollama' || agente.somenteLocal
        const alvo = reservas.find((r) => !soLocal || local(r.provedor))
        if (!alvo) {
          trocou = true
          passo(tr.t('roda.bloqueouNuvem', { provedor: reservas[0]?.provedor ?? '' }), 'falhou')
          throw erro
        }
        trocou = true
        cerebro = {
          ...agente,
          provedor: alvo.provedor,
          modelo: alvo.modelo,
          ...(alvo.contaId ? { contaIaId: alvo.contaId } : {}),
        }
        provedor = this.provedor(cerebro, usouConta)
        db.atualizaExecucao(e.id, { provedor: alvo.provedor, modelo: alvo.modelo, contaId: alvo.contaId })
        passo(
          tr.t('roda.trocouReserva', { modelo: cerebro.modelo, erro: erro.message.slice(0, 80) }),
          'feito',
        )
      }
      try {
        provedor = this.provedor(agente, usouConta)
      } catch (erro) {
        trocaParaReserva(erro as Error)
        provedor = this.provedor(cerebro, usouConta)
      }
      const ferramentasDaVolta = () => {
        const nativo = cerebro.provedor === 'anthropic'
        const liberadas = nativo ? null : liberadasDe(historico)
        return kit
          .filter((f) => nativo || !adiados.has(f.nome) || liberadas?.has(f.nome))
          .map(({ nome, descricao, parametros }) => ({
            nome,
            descricao,
            parametros,
            ...(nativo && adiados.has(nome) ? { adiada: true } : {}),
          }))
      }
      this.estado(ws.id, agente.id, 'pensando', e.titulo)

      const naMaquina = Boolean(agente.maquinaId && this.o.maquinas)
      const nativasDoCli = (f: Ferramenta) => !naMaquina && f.grupo === 'arquivos'
      if ((cerebro.provedor === 'claude-code' || cerebro.provedor === 'codex') && this.o.enderecoPonte) {
        tokenPonte = randomBytes(24).toString('base64url')
        pelaPonte = true
        const daPonte = ponteSobDemanda({
          execucaoId: e.id,
          kit: kit.filter((f) => !nativasDoCli(f)),
          adiados,
          chama: async (nome, argumentos) => {
            const f = acha(nome)
            if (!f || nativasDoCli(f)) return { texto: `You do not have the tool ${nome}.`, erro: true }
            const c: Chamada = { id: `ponte-${randomBytes(6).toString('hex')}`, nome, argumentos }
            const v = decide(
              acaoDe(f, argumentos),
              camadasDe(agente, ws, agente.setorId ? db.setor(agente.setorId) : null, kit),
            )
            if (v.decisao === 'negar')
              return {
                texto: `Blocked by the autonomy policy (${v.motivo}). Do not try again or work around it; tell the person what was left missing.`,
                erro: true,
              }
            if (v.decisao === 'perguntar') {
              const ap = db.criaAprovacao({
                workspaceId: ws.id,
                execucaoId: e.id,
                agenteId: agente.id,
                conversaId: e.conversaId,
                ferramenta: nome,
                argumentos,
                chamadaId: c.id,
                titulo: f.titulo(argumentos),
                resumo: resumoDe(c, idioma),
                risco: f.risco(argumentos),
                motivo: v.motivo,
                liberavel: v.liberavel,
                irreversivel: ehIrreversivel(acaoDe(f, argumentos)),
              })
              if (f.impressao) this.impressaoDoPedido.set(ap.id, f.impressao)
              this.avisa(ws.id, { tipo: 'aprovacao', aprovacao: ap })
              this.postaPedido(e, agente, ap.id, f.titulo(argumentos))
              this.estado(ws.id, agente.id, 'esperando', f.titulo(argumentos))
              const decisao = await this.esperaDecisao(ap.id, sinal)
              this.estado(ws.id, agente.id, 'trabalhando', f.titulo(argumentos))
              if (decisao !== 'approved')
                return {
                  texto:
                    decisao === 'expirou'
                      ? f.pedePessoa
                        ? 'Nobody has taken it yet. The request stays open in the conversation: when the person does it, you are called back here and continue from where you stopped. End your turn saying, in one line, what you expect from them; do not ask again.'
                        : 'Nobody decided in 30 minutes. The request stays open: if the person decides later, you are called back. Say in one line that the action is waiting for their OK.'
                      : 'The person declined this action. Do not try again; say what was left missing.',
                  erro: true,
                }
            } else if (v.verificar) {
              const ver = await this.verifica(agente, ws, e, f, c, (uso) => salva({ tokens: uso }))
              if (!ver.permitir)
                return {
                  texto: `The auto-mode verifier blocked this action: ${ver.motivo}.`,
                  erro: true,
                }
            }
            const r = await executa(c)
            if (r.aguarda) return { texto: 'Request sent. The reply arrives later, in this conversation.' }
            return {
              texto: r.conteudo,
              ...(r.imagem ? { imagem: r.imagem } : {}),
              ...(r.erro ? { erro: true } : {}),
            }
          },
        })
        this.pontes.set(tokenPonte, daPonte)
      }
      const ponte =
        tokenPonte && this.o.enderecoPonte
          ? {
              url: `${this.o.enderecoPonte()}/api/mcp/bridge`,
              token: tokenPonte,
              semNativas: naMaquina ? [...TERMINAL_DO_CLI, ...ARQUIVOS_DO_CLI] : TERMINAL_DO_CLI,
            }
          : undefined

      let barradasSeguidas = 0
      let barradas = 0
      for (let volta = 0; volta < voltasDe(e, this.o.maxVoltas ?? 12); volta++) {
        if (sinal?.aborted) return
        const pedido = () =>
          comLimite(
            'The provider response',
            tempoDaResposta(e, this.o.tempoProvedorMs ?? 30 * 60_000),
            sinal,
            (s) =>
              provedor.responde({
                sistema: comIndice(this.sistema(agente, ws), indiceDosApps),
                turnos: aliviaImagens(semReferenciasOrfas(historico, nomesDoKit)),
                ferramentas: ferramentasDaVolta(),
                modelo: cerebro.modelo,
                esforco: agente.esforco,
                pasta,
                ...(ponte ? { ponte } : {}),
                sinal: s,
              }),
          )
        const pedidoComRepeticao = () =>
          comRepeticao(pedido, this.o.repeticao ?? POLITICA_PADRAO, {
            sinal,
            ...(this.o.dorme ? { dorme: this.o.dorme } : {}),
            aoRepetir: ({ tentativa, de, esperaMs, motivo }) =>
              passo(
                tr.t('roda.falhaTemporariaTentativa', {
                  motivo: motivo.slice(0, 60),
                  tentativa,
                  de,
                  seg: (esperaMs / 1000).toFixed(1),
                }),
                'falhou',
              ),
          })
        let r: Awaited<ReturnType<Provedor['responde']>>
        try {
          r = await pedidoComRepeticao()
        } catch (erro) {
          if (sinal?.aborted) return
          trocaParaReserva(erro as Error)
          r = await pedidoComRepeticao()
        }
        if (sinal?.aborted) return
        historico.push({ papel: 'assistente', texto: r.texto, chamadas: r.chamadas })
        salva({ tokens: r.uso })

        if (!r.chamadas.length) {
          this.conclui(e, agente, r.texto, passos, partes)
          salva({ estado: 'ready' })
          return
        }

        const resultados: Resultado[] = []
        const pendentes: { c: Chamada; v: Veredito }[] = []
        const aguardando: Id[] = []
        const camadas = camadasDe(agente, ws, agente.setorId ? db.setor(agente.setorId) : null, kit)
        for (const c of r.chamadas) {
          const f = acha(c.nome)
          const v = f ? decide(acaoDe(f, c.argumentos), camadas) : null
          if (f && v?.decisao === 'negar') {
            passos = [
              ...passos,
              {
                texto: tr.t('roda.bloqueado', { titulo: f.titulo(c.argumentos) }),
                estado: 'falhou',
                em: agora(),
              },
            ]
            resultados.push({
              chamadaId: c.id,
              nome: c.nome,
              conteudo: `Blocked by the autonomy policy (${v.motivo}). Do not try again or work around it; tell the person what was left missing.`,
              erro: true,
            })
          } else if (
            f &&
            v?.decisao === 'perguntar' &&
            !(
              this.trabalhoLiberado.has(e.id) &&
              v.liberavel &&
              !f.pedePessoa &&
              !ehIrreversivel(acaoDe(f, c.argumentos))
            )
          )
            pendentes.push({ c, v })
          else if (
            f &&
            v?.verificar &&
            !(await this.verifica(agente, ws, e, f, c, (uso) => salva({ tokens: uso }))).permitir
          ) {
            const ver = this.ultimaVerificacao
            barradas++
            barradasSeguidas++
            if (barradasSeguidas >= MAX_BLOQUEIOS_SEGUIDOS || barradas >= MAX_BLOQUEIOS) {
              pendentes.push({
                c,
                v: {
                  decisao: 'perguntar',
                  motivo: tr.t('roda.verificadorBarrouVezes', {
                    n: barradasSeguidas,
                    motivo: ver.motivo,
                  }),
                  origem: v.origem,
                  liberavel: false,
                },
              })
              barradasSeguidas = 0
            } else {
              passos = [
                ...passos,
                {
                  texto: tr.t('roda.barradoVerificador', { titulo: f.titulo(c.argumentos) }),
                  estado: 'falhou',
                  em: agora(),
                },
              ]
              resultados.push({
                chamadaId: c.id,
                nome: c.nome,
                conteudo: `The auto-mode verifier blocked this action: ${ver.motivo}. Look for a safer way that fulfills the request; if there is none, tell the person what you need from them.`,
                erro: true,
              })
            }
          } else {
            if (v?.verificar) barradasSeguidas = 0
            const res = await executa(c)
            if (res.aguarda) aguardando.push(res.aguarda)
            else resultados.push(res)
          }
        }
        historico.push({ papel: 'ferramenta', resultados })

        if (aguardando.length && !pendentes.length) {
          if (r.texto || partes.length) this.posta(e, agente, r.texto, partes.splice(0))
          salva({ estado: 'waiting' })
          this.estado(ws.id, agente.id, 'trabalhando', this.esperandoQuem(aguardando, idioma))
          this.retomaSePronta(e.id)
          return
        }

        if (pendentes.length) {
          const novas: Parte[] = []
          for (const { c, v } of pendentes) {
            const f = acha(c.nome)
            if (!f) continue
            const ap = db.criaAprovacao({
              workspaceId: ws.id,
              execucaoId: e.id,
              agenteId: agente.id,
              conversaId: e.conversaId,
              ferramenta: c.nome,
              argumentos: c.argumentos,
              chamadaId: c.id,
              titulo: f.titulo(c.argumentos),
              resumo: resumoDe(c, idioma),
              risco: f.risco(c.argumentos),
              motivo: v.motivo,
              liberavel: v.liberavel,
              irreversivel: ehIrreversivel(acaoDe(f, c.argumentos)),
            })
            if (f.impressao) this.impressaoDoPedido.set(ap.id, f.impressao)
            novas.push({ tipo: 'aprovacao', aprovacaoId: ap.id })
            this.avisa(ws.id, { tipo: 'aprovacao', aprovacao: ap })
            passos = [...passos, { texto: f.titulo(c.argumentos), estado: 'esperando', em: agora() }]
          }
          const texto =
            r.texto ||
            textoDoPedido(
              novas.length,
              acha(pendentes.at(-1)?.c.nome ?? '')?.titulo(pendentes.at(-1)?.c.argumentos ?? {}) ?? '',
            )
          this.posta(e, agente, texto, [...partes.splice(0), ...novas])
          const esperou = salva({ estado: 'waiting' })
          if (esperou) this.marcaDelegacao(esperou, 'needs_info')
          this.estado(
            ws.id,
            agente.id,
            'esperando',
            pendentes.length === 1
              ? (acha(pendentes[0]?.c.nome ?? '')?.titulo(pendentes[0]?.c.argumentos ?? {}) ?? '')
              : tr.t('roda.acoesParaAprovar', { n: pendentes.length }),
          )
          return
        }
      }
      throw new Error(tr.t('roda.limiteDeVoltas'))
    } catch (erro) {
      if (sinal?.aborted) return
      const msgBruta = (erro as Error).message
      const msg = erroLegivel(msgBruta)
      if (erro instanceof ErroDeConta) {
        logaBruto(erro)
        this.o.registraErro?.(
          ws.id,
          {
            tipo: `provedor.${erro.codigo}`,
            mensagem: redige(erro.bruto).replace(/\s+/g, ' ').slice(0, 500),
          },
          `${erro.provedor} de ${agente.nome}`,
        )
      }
      if (
        erro instanceof ErroDeConta &&
        (erro.codigo === 'conta_desconectada' || erro.codigo === 'login_expirado') &&
        e.tentativas < ESPERAS_DE_CONTA
      ) {
        const aviso = tr.t('roda.contaDesconectada', { provedor: erro.provedor })
        passos = [...passos, { texto: aviso, estado: 'esperando', em: agora() }]
        salva({
          estado: 'queued',
          erro: aviso,
          tentativas: e.tentativas + 1,
          tentarEm: agora() + 2 * 60_000,
        })
        if (e.tentativas === 0 && !e.rotinaId && !this.semPessoa(e))
          this.posta(e, agente, aviso, partes.splice(0))
        this.estado(ws.id, agente.id, 'trabalhando', tr.t('roda.esperandoConta'))
        return
      }
      if (
        erro instanceof ErroDeConta &&
        ((erro.codigo === 'limite_esgotado' && e.tentativas < MAX_TENTATIVAS) ||
          (erro.codigo === 'falha_do_provedor' && e.tentativas < 1))
      ) {
        const limite = erro.codigo === 'limite_esgotado'
        const volta = limite
          ? Math.max(erro.voltaEm ?? agora() + 30 * 60_000, agora()) + 60_000
          : agora() + 30_000
        const quandoAs = quandoNoIdioma(volta, ws.ajustes.fuso, idioma)
        const aviso = limite
          ? tr.t('roda.limiteContaProvedor', { provedor: erro.provedor, quando: quandoAs })
          : tr.t('roda.provedorParou', { provedor: erro.provedor })
        passos = [...passos, { texto: aviso, estado: 'esperando', em: agora() }]
        salva({ estado: 'queued', erro: aviso, tentativas: e.tentativas + 1, tentarEm: volta })
        if (limite && e.tentativas === 0) this.posta(e, agente, aviso, partes.splice(0))
        const atividade = limite
          ? tr.t('roda.voltaQuando', { quando: quandoAs })
          : tr.t('roda.tentandoDeNovo')
        this.estado(ws.id, agente.id, limite ? 'dormindo' : 'trabalhando', atividade)
        return
      }
      if (!(erro instanceof ErroDeConta) && TEMPORARIO.test(msgBruta) && e.tentativas < MAX_TENTATIVAS) {
        const espera = Math.min(15_000 * 2 ** e.tentativas, 300_000) + Math.floor(Math.random() * 3000)
        passos = [
          ...passos,
          {
            texto: tr.t('roda.falhaTemporariaTento', {
              motivo: msg.slice(0, 60),
              seg: Math.round(espera / 1000),
            }),
            estado: 'esperando',
            em: agora(),
          },
        ]
        salva({ estado: 'queued', erro: msg, tentativas: e.tentativas + 1, tentarEm: agora() + espera })
        this.estado(ws.id, agente.id, 'trabalhando', tr.t('roda.tentandoDeNovo'))
        return
      }
      const falha = salva({ estado: 'failed', erro: msg, erroConta: erroContaDaExecucao(erro) })
      if (falha) this.fechaDelegacao(falha, 'failed', msg)
      const parteErro: Parte =
        erro instanceof ErroDeConta
          ? {
              tipo: 'erro',
              texto: mensagemDoErro(erro.codigo, erro.provedor, erro.voltaEm, ws.ajustes.fuso, idioma),
              codigo: erro.codigo,
              conta: erro.provedor,
              ...(erro.voltaEm ? { voltaEm: erro.voltaEm } : {}),
            }
          : { tipo: 'erro', texto: msg }
      this.posta(e, agente, '', [...partes, parteErro])
      this.estado(ws.id, agente.id, 'falhou', msg.slice(0, 120))
      if (e.rotinaId) {
        const rot = db.atualizaRotina(e.rotinaId, { ultimoEstado: 'failed' })
        if (rot) this.avisa(ws.id, { tipo: 'rotina', rotina: rot })
      }
    } finally {
      if (tokenPonte) this.pontes.delete(tokenPonte)
    }
  }
}
