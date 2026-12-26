import { randomBytes } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Db } from '@broto/db'
import {
  type Agent,
  effectiveAccess,
  englishTool,
  type Id,
  isIrreversible,
  MAX_BLOCKS,
  MAX_CONSECUTIVE_BLOCKS,
  OPEN_DELEGATION,
  type Part,
  type Provider as ProvedorId,
  type Run,
  readableError,
  redact,
  type Step,
  type Verdict,
} from '@broto/types'
import { AccountError, logRaw } from '../accountError'
import { coreTranslator } from '../catalogs/core'
import { demandUnderBridge, withIndex } from '../demandUnderBridge'
import { type Call, type Provider, type Result, relieveImages, type Turn } from '../history'
import { withLimit } from '../limit'
import { leftTheTeam } from '../management/check'
import { envelope } from '../outsideContent'
import { openPrAppByThe } from '../projectContract'
import { DEFAULT_POLICY, withRepetition } from '../repeat'
import { applyReductions } from '../scope'
import { acceptReread, blockReturnedScreen, REREAD, rereadNote, withReread } from '../screenReturned'
import { modelReceivedScreen } from '../screenSeen'
import {
  DEFAULT_LIMIT,
  indexText,
  releasedOf,
  search,
  searchDefinition,
  searchRecord,
  searchText,
  split,
  withoutOrphanReferences,
} from '../toolSearch'
import { actionOf, available, layersOf } from '../tools'
import { prGateBefore } from '../tools/commands'
import { agentFolder, type Context, hideSecrets, OF_MACHINE, type Tool } from '../tools/common'
import { failedPart, failureOf, waitingPart } from './accountFailure'
import { bridgeCallId, bridgeRecorder, fromBridge, INTERRUPTED, unfinished } from './bridgeCalls'
import { decideIn, languageWhen, now, requestText, runFields, summaryOf, titleOf } from './common'
import { MAX_CUT_REPLIES, notRun } from './cutReply'
import { denied, unapproved } from './refusals'
import { RoutineEngine } from './routines'
import { enableShared } from './shared'

const CLI_TERMINAL = ['Bash', 'BashOutput', 'KillShell', 'KillBash']

const CLI_WEB = ['WebFetch', 'WebSearch']

const CLI_FILES = ['Read', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Glob', 'Grep', 'LS']

const roundsOf = (e: Pick<Run, 'segundoPlano'>, base: number) =>
  e.segundoPlano ? Math.max(40, base * 3) : base

export const responseTime = (e: Pick<Run, 'segundoPlano'>, base: number) =>
  e.segundoPlano ? Math.max(3 * 60 * 60_000, base) : base

const MAX_ATTEMPTS = 3

const INTERRUPTED_BY_RESTART =
  'This action was interrupted by a restart midway. It may have taken effect: check before repeating.'

const ACCOUNT_WAITS = 15

const TEMPORARY =
  /\b(429|500|502|503|504|529)\b|rate.?limit|overload|timed? ?out|ECONNRESET|ETIMEDOUT|ECONNREFUSED|fetch failed|socket hang up|temporar|unavailable|indispon/i

export abstract class EngineRun extends RoutineEngine {
  async exec(e: Run, signal?: AbortSignal) {
    const db = this.db
    if (leftTheTeam(db, e.workspaceId, e.pessoaId)) {
      this.target(e.id)
      return
    }
    const ofDatabase = db.agent(e.agenteId)
    const ws = db.workspace(e.workspaceId)
    if (!ofDatabase || !ws) {
      db.updateRun(e.id, { estado: 'failed', erro: coreTranslator().t('roda.semAgente') })
      return
    }
    const agent = ofDatabase.maquinaId ? ofDatabase : { ...ofDatabase, maquinaId: await this.teamMachine(ws) }
    const language = this.timeLanguage(e.pessoaId, agent)
    const tr = coreTranslator(language)
    const blocked = e.passos.length === 0 ? this.block(agent, ws, e.pessoaId) : null
    if (blocked) {
      const x = db.updateRun(e.id, { estado: 'failed', erro: blocked })
      if (x) this.notify(ws.id, { tipo: 'execucao', execucao: x })
      if (e.conversaId) this.post(e, agent, '', [{ tipo: 'error', texto: blocked }])
      return
    }
    if (e.passos.length === 0 && this.postponePreciseIf(e, agent, ws)) return
    const folder = agentFolder(this.o.dataDir, agent.id)
    await mkdir(folder, { recursive: true })
    if (!agent.maquinaId) enableShared(join(this.o.dataDir, 'compartilhadas', ws.id), folder)
    await this.bringAttachments(e, folder, agent.maquinaId)
    const history = await this.openHistory(e, agent, ws)
    let steps: Step[] = [...e.passos]
    const parts: Part[] = []
    const ctx: Context = {
      db,
      agente: agent,
      execucao: e,
      pasta: folder,
      idioma: language,
      avisa: (a) => this.notify(ws.id, a),
      partes: parts,
      enfileira: (x) => {
        if (e.outsideOrigin) db.markOutsideOrigin(x.id)
        this.enqueue(x)
      },
      ...(agent.maquinaId && this.o.maquinas
        ? { maquina: { id: agent.maquinaId, central: this.o.maquinas } }
        : {}),
      ...(this.o.cofre ? { cofre: this.o.cofre } : {}),
      ...(this.o.ganchos ? { ganchos: this.o.ganchos } : {}),
      ...(this.o.comandos ? { comandos: this.o.comandos } : {}),
      ...(this.o.comandos ? { comandos: this.o.comandos } : {}),
      processos: this.processos,
      paraTrabalho: (id: Id) => {
        this.target(id)
      },
      ...(this.o.urlPublica ? { urlPublica: this.o.urlPublica } : {}),
    }
    ctx.buscaSimilar
    ctx.buscaSimilar = this.similarSearch(agent, ws.id)
    ctx.delega = (p) => this.delegate(e, agent, ctx.chamadaId ?? '', p, parts)
    ctx.recebe = (d) => {
      this.receive({ ...d, outsideOrigin: e.outsideOrigin })
    }
    ctx.direta = (personId, target) => this.direct(ws.id, personId, target).id
    const save = (d: Parameters<Db['updateRun']>[1]) => {
      const x = db.updateRun(e.id, { passos: steps, historico: relieveImages(history), ...d })
      if (x) this.notify(ws.id, { tipo: 'execucao', execucao: x })
      return x
    }
    const step = (text: string, state: Step['estado'], tool?: string) => {
      steps = [...steps, { texto: text, estado: state, em: now(), ...(tool ? { ferramenta: tool } : {}) }]
      save({})
    }
    const lastMark = (state: Step['estado'], extra: Partial<Step> = {}) => {
      const last = steps[steps.length - 1]
      if (last) steps = [...steps.slice(0, -1), { ...last, ...extra, estado: state }]
    }

    const timeAccess = e.conversaId
      ? applyReductions(agent, ws.ajustes.principalId ?? null, this.reductions(e.conversaId, agent.id))
      : {
          ...agent,
          acessos: {
            ...agent.acessos,
            management: effectiveAccess(agent, 'management', ws.ajustes.principalId),
          },
        }
    if (!timeAccess.maquinaId) delete ctx.maquina
    if (this.o.apps) {
      const apps = this.o.apps
      ctx.credencialGit = () => apps.gitCredential(timeAccess)
    }
    const recorder = bridgeRecorder(db, e.id, history, () => save({}))
    const kit = [
      ...available(timeAccess.acessos).filter((f) => timeAccess.maquinaId || !OF_MACHINE.has(f.nome)),
      ...(this.o.apps?.toolsFor(timeAccess) ?? []),
    ]
    const { carregadas, adiadas } = split(kit, this.o.limiteFerramentas ?? DEFAULT_LIMIT)
    const postponed = new Set(adiadas.map((f) => f.nome))
    const appsIndex = adiadas.length ? indexText(this.o.apps?.indexFor?.(timeAccess) ?? []) : ''
    let bridgeByThe = false
    const searches = new Map<string, NonNullable<Step['busca']>>()
    if (adiadas.length && !steps.some((p) => p.kit)) {
      const n = adiadas.length
      steps = [
        ...steps,
        {
          texto: tr.plural('roda.kitSobDemanda', n),
          estado: 'feito',
          em: now(),
          kit: { carregadas: carregadas.length + 1, sobDemanda: n },
        },
      ]
    }
    if (adiadas.length) {
      const def = searchDefinition(adiadas.length)
      kit.push({
        ...def,
        grupo: 'ferramentas',
        nivel: 'read',
        categoria: 'conhecimento',
        risco: () => 'low',
        titulo: (a) => tr.t('roda.procurando', { consulta: String(a.consulta ?? '').slice(0, 60) }),
        deFora: () => 'app tools search',
        executa: async (c, a) => {
          const query = String(a.consulta ?? '')
          const found = search(query, adiadas, Number(a.limite) || 5)
          if (c.chamadaId)
            searches.set(
              c.chamadaId,
              searchRecord(query, found, (g) =>
                g.startsWith('app:') ? (db.connection(g.slice(4))?.nome ?? g.slice(4)) : g,
              ),
            )
          const bridgeAs = {
            porDespachante: bridgeByThe,
            usoDoApp: (g: string) => this.o.apps?.appUsage?.(g),
          }
          return { texto: searchText(found, bridgeAs), referencias: found.map((f) => f.nome) }
        },
      })
    }
    const find = (name: string) => kit.find((f) => f.nome === englishTool(name))
    const titleFor = (c?: Call) => {
      const f = c && find(c.nome)
      return f ? titleOf(f, c.argumentos, language) : ''
    }
    const kitNames = new Set(kit.map((f) => f.nome))

    const execute = async (c: Call): Promise<Result & { aguarda?: Id }> => {
      const f = find(c.nome)
      if (!f) {
        return {
          chamadaId: c.id,
          nome: c.nome,
          conteudo: `You do not have access to the tool ${c.nome}.`,
          erro: true,
        }
      }
      if (openPrAppByThe(c.nome)) {
        const block = await prGateBefore(ctx, c.nome, c.argumentos).catch(() => null)
        if (block) return { chamadaId: c.id, nome: c.nome, conteudo: block, erro: true }
      }
      step(titleOf(f, c.argumentos, language), 'rodando', f.nome)
      this.state(ws.id, agent.id, 'working', titleOf(f, c.argumentos, language))
      const ef =
        f.nivel === 'write' && f.nome !== 'call_agent'
          ? db.startEffect({
              workspaceId: ws.id,
              execucaoId: e.id,
              chamadaId: c.id,
              ferramenta: c.nome,
              argumentos: c.argumentos,
            })
          : null
      try {
        ctx.chamadaId = c.id
        const blocked = f.actsOnScreen ? await blockReturnedScreen({ ...ctx, sinal: signal }) : null
        if (blocked) {
          lastMark('falhou', {
            texto: tr.t('roda.telaUsada', { titulo: titleOf(f, c.argumentos, language) }),
          })
          if (ef) db.closeEffect(ef.id, 'failed', blocked.notice)
          return { chamadaId: c.id, nome: c.nome, ...blocked.shown }
        }
        const r = await withLimit(
          `The tool ${c.nome}`,
          this.o.tempoFerramentaMs ?? 10 * 60_000,
          signal,
          (s) => f.executa({ ...ctx, sinal: s }, c.argumentos),
        )
        if (['schedule_return', 'return_when', 'schedule_routine_for'].includes(c.nome))
          this.comVolta.add(e.id)
        if (typeof r !== 'string' && r.aguarda) {
          lastMark('esperando')
          return { chamadaId: c.id, nome: c.nome, conteudo: '', aguarda: r.aguarda }
        }
        const record = searches.get(c.id)
        lastMark('feito', record ? { busca: record } : {})
        const raw = typeof r === 'string' ? r : r.texto
        const content = f.deFora ? envelope(f.deFora(c.argumentos), raw) : raw
        if (ef) db.closeEffect(ef.id, 'done', content)
        return typeof r === 'string'
          ? { chamadaId: c.id, nome: c.nome, conteudo: content }
          : {
              chamadaId: c.id,
              nome: c.nome,
              conteudo: content,
              ...(r.imagem ? { imagem: r.imagem } : {}),
              ...(r.imagemTipo ? { imagemTipo: r.imagemTipo } : {}),
              ...(r.referencias ? { referencias: r.referencias } : {}),
            }
      } catch (error) {
        lastMark('falhou')
        const raw = redact(hideSecrets(agent.id, error instanceof Error ? error.message : String(error)))
        const message = f.deFora ? envelope(f.deFora(c.argumentos), raw) : raw
        if (ef) db.closeEffect(ef.id, 'failed', message)
        return { chamadaId: c.id, nome: c.nome, conteudo: `Error: ${message}`, erro: true }
      }
    }

    const fail = (message: string, errorPart: Part, text = '', before: Part[] = [], after: Part[] = []) => {
      const accountFailure = failureOf(errorPart) ?? undefined
      const failure = save({ estado: 'failed', erro: message, accountFailure })
      if (failure) this.closeDelegation(failure, 'failed', message)
      this.post(e, agent, text, [...before, ...parts, errorPart, ...after])
      this.state(ws.id, agent.id, 'failed', message.slice(0, 120))
      if (e.rotinaId) {
        const rot = db.updateRoutine(e.rotinaId, { ultimoEstado: 'failed' })
        if (rot) this.notify(ws.id, { tipo: 'rotina', rotina: rot })
      }
    }

    let tokenBridge: string | null = null
    try {
      const endBefore = history[history.length - 1]
      if (endBefore?.papel === 'assistente' && endBefore.chamadas.length)
        history.push({ papel: 'ferramenta', resultados: [] })
      const last = history[history.length - 1]
      const previous = history[history.length - 2]
      if (last?.papel === 'ferramenta' && previous?.papel === 'assistente') {
        const done = new Set(last.resultados.map((r) => r.chamadaId))
        const apps = db.runApprovals(e.id)
        const dels = db.originDelegations(e.id)
        const waiting: Id[] = []
        for (const c of previous.chamadas.filter((x) => !done.has(x.id))) {
          const app = apps.find((a) => a.chamadaId === c.id)
          const d = dels.find((x) => x.chamadaId === c.id && x.espera)
          if (fromBridge(c)) {
            last.resultados.push(unfinished(db, e.id, c, INTERRUPTED))
          } else if (d) {
            if (OPEN_DELEGATION.includes(d.estado)) waiting.push(d.id)
            else last.resultados.push(this.responseOf(d, c))
          } else if (app?.estado === 'approved') {
            const r = await execute(c)
            if (r.aguarda) waiting.push(r.aguarda)
            else last.resultados.push(r)
          } else if (app) {
            steps = [
              ...steps,
              {
                texto: tr.t('roda.recusado', { titulo: titleFor(c) || c.nome }),
                estado: 'falhou',
                em: now(),
              },
            ]
            last.resultados.push({
              chamadaId: c.id,
              nome: c.nome,
              conteudo: 'The person declined this action. Do not try again; say what was left missing.',
              erro: true,
            })
          } else if (db.effect(e.id, c.id)) {
            last.resultados.push(unfinished(db, e.id, c, INTERRUPTED_BY_RESTART))
          } else {
            const r = await execute(c)
            if (r.aguarda) waiting.push(r.aguarda)
            else last.resultados.push(r)
          }
        }
        if (waiting.length) {
          if (parts.length) this.post(e, agent, '', parts.splice(0))
          save({ estado: 'waiting' })
          this.state(ws.id, agent.id, 'working', this.waitingWho(waiting, language))
          this.resumeReadyIf(e.id)
          return
        }
      }

      let brain: Agent = agent
      let provider: Provider
      let swapped = false
      const reserves: { provedor: ProvedorId; modelo: string; contaId: string | null }[] = agent.modeloReserva
        ?.length
        ? agent.modeloReserva.map((r) => ({ ...r, contaId: r.contaId ?? null }))
        : agent.reserva
          ? [{ ...agent.reserva, contaId: null }]
          : []
      let usedAccount: Id | null = e.contaId ?? null
      const didUseAccount = (id: Id, from?: string) => {
        if (id === usedAccount) return
        const before = from ?? (usedAccount ? db.aiAccount(usedAccount)?.apelido : null)
        usedAccount = id
        db.updateRun(e.id, { contaId: id })
        const fresh = db.aiAccount(id)?.apelido
        if (before && fresh) step(tr.t('roda.trocouConta', { nova: fresh, antes: before }), 'feito')
      }
      const swapForReserve = (error: Error) => {
        if (swapped || !reserves.length || agent.politicaTroca === 'never') throw error
        const local = (p: string) => p === 'ollama' || p === 'demo'
        const localOnly = agent.provedor === 'ollama' || agent.somenteLocal
        const target = reserves.find((r) => !localOnly || local(r.provedor))
        if (!target) {
          swapped = true
          step(tr.t('roda.bloqueouNuvem', { provedor: reserves[0]?.provedor ?? '' }), 'falhou')
          throw error
        }
        swapped = true
        brain = {
          ...agent,
          provedor: target.provedor,
          modelo: target.modelo,
          ...(target.contaId ? { contaIaId: target.contaId } : {}),
        }
        provider = this.provider(brain, didUseAccount)
        db.updateRun(e.id, { provedor: target.provedor, modelo: target.modelo, contaId: target.contaId })
        step(tr.t('roda.trocouReserva', { modelo: brain.modelo, erro: error.message.slice(0, 80) }), 'feito')
      }
      try {
        provider = this.provider(agent, didUseAccount)
      } catch (error) {
        swapForReserve(error as Error)
        provider = this.provider(brain, didUseAccount)
      }
      const rollbackTools = () => {
        const native = brain.provedor === 'anthropic'
        const released = native ? null : releasedOf(history)
        const bridged = new Set(
          history.flatMap((t) =>
            t.papel === 'assistente' ? t.chamadas.filter(fromBridge).map((c) => c.nome) : [],
          ),
        )
        return kit
          .filter((f) => native || !postponed.has(f.nome) || released?.has(f.nome) || bridged.has(f.nome))
          .map(({ nome, descricao, parametros }) => ({
            nome,
            descricao,
            parametros,
            ...(native && postponed.has(nome) && !bridged.has(nome) ? { adiada: true } : {}),
          }))
      }
      this.state(ws.id, agent.id, 'thinking', e.titulo)

      const inMachine = Boolean(agent.maquinaId && this.o.maquinas)
      const withoutCliFiles = inMachine || Boolean(e.outsideOrigin)
      const cliNative = (f: Tool) => !withoutCliFiles && f.grupo === 'files' && f.nome !== 'read_file'
      if ((brain.provedor === 'claude-code' || brain.provedor === 'codex') && this.o.enderecoPonte) {
        tokenBridge = randomBytes(24).toString('base64url')
        bridgeByThe = true
        const ofBridge = demandUnderBridge({
          execucaoId: e.id,
          kit: kit.filter((f) => !cliNative(f)).map(withReread),
          adiados: postponed,
          chama: async (name, args) => {
            const f = find(name)
            if (!f || cliNative(f)) return { texto: `You do not have the tool ${name}.`, erro: true }
            const { [REREAD]: reread, ...own } = args
            const c: Call = { id: bridgeCallId(randomBytes(6).toString('hex')), nome: name, argumentos: own }
            const v = decideIn(language, actionOf(f, own), {
              ...layersOf(agent, ws, agent.setorId ? db.department(agent.setorId) : null, kit),
              outsideOrigin: e.outsideOrigin,
            })
            if (v.decisao === 'negar') return denied(v.motivo)
            const see =
              v.decisao !== 'perguntar' && v.verificar
                ? await this.verify(agent, ws, e, f, c, (usage) => save({ tokens: usage }))
                : null
            if (v.decisao === 'perguntar' || see?.unanswered) {
              const app = db.createApproval({
                workspaceId: ws.id,
                execucaoId: e.id,
                agenteId: agent.id,
                conversaId: e.conversaId,
                ferramenta: name,
                argumentos: own,
                chamadaId: c.id,
                titulo: titleOf(f, own, language),
                resumo: summaryOf(c, language),
                risco: f.risco(own),
                motivo: see?.unanswered ? see.motivo : v.motivo,
                liberavel: !see?.unanswered && v.liberavel,
                irreversivel: isIrreversible(actionOf(f, own)),
              })
              if (f.impressao) this.impressaoDoPedido.set(app.id, f.impressao)
              this.notify(ws.id, { tipo: 'aprovacao', aprovacao: app })
              this.postRequest(e, agent, app.id, titleOf(f, own, language))
              this.state(ws.id, agent.id, 'waiting', titleOf(f, own, language))
              const decision = await this.waitDecision(app.id, signal)
              this.state(ws.id, agent.id, 'working', titleOf(f, own, language))
              if (decision !== 'approved') return unapproved(decision, f.pedePessoa)
            } else if (see && !see.permitir) {
              return { texto: `The auto-mode verifier blocked this action: ${see.motivo}.`, erro: true }
            }
            if (f.actsOnScreen) acceptReread(ctx, reread)
            const startedAt = Date.now()
            const finish = recorder.start(c)
            const { aguarda, ...r } = await execute(c)
            const sent = 'Request sent. The reply arrives later, in this conversation.'
            finish(aguarda ? { ...r, conteudo: sent } : r)
            if (aguarda) return { texto: sent }
            return {
              texto: r.conteudo + rereadNote(ctx, startedAt),
              ...(r.imagem ? { imagem: r.imagem } : {}),
              ...(r.erro ? { erro: true } : {}),
            }
          },
        })
        this.pontes.set(tokenBridge, ofBridge)
      }
      const bridge =
        tokenBridge && this.o.enderecoPonte
          ? {
              url: `${this.o.enderecoPonte()}/api/mcp/bridge`,
              token: tokenBridge,
              semNativas: [
                ...CLI_TERMINAL,
                ...(withoutCliFiles ? CLI_FILES : []),
                ...(e.outsideOrigin ? CLI_WEB : []),
              ],
            }
          : undefined

      let blockedConsecutive = 0
      let rejected = 0
      let cutConsecutive = 0
      for (let rollback = 0; rollback < roundsOf(e, this.o.maxVoltas ?? 12); rollback++) {
        if (signal?.aborted) return
        const request = () => {
          recorder.seal()
          return withLimit(
            'The provider response',
            responseTime(e, this.o.tempoProvedorMs ?? 30 * 60_000),
            signal,
            (s) =>
              provider.responde({
                sistema: withIndex(this.system(agent, ws), appsIndex),
                turnos: relieveImages(withoutOrphanReferences(history, kitNames)),
                ferramentas: rollbackTools(),
                modelo: brain.modelo,
                esforco: agent.esforco,
                pasta: folder,
                ...(bridge ? { ponte: bridge } : {}),
                sinal: s,
              }),
          )
        }
        const requestWithRepetition = () =>
          withRepetition(request, this.o.repeticao ?? DEFAULT_POLICY, {
            sinal: signal,
            ...(this.o.dorme ? { dorme: this.o.dorme } : {}),
            aoRepetir: ({ tentativa, de, esperaMs, motivo }) =>
              step(
                tr.t('roda.falhaTemporariaTentativa', {
                  motivo: motivo.slice(0, 60),
                  tentativa,
                  de,
                  seg: (esperaMs / 1000).toFixed(1),
                }),
                'falhou',
              ),
          })
        let r: Awaited<ReturnType<Provider['responde']>>
        try {
          r = await requestWithRepetition()
        } catch (error) {
          if (signal?.aborted) return
          swapForReserve(error as Error)
          r = await requestWithRepetition()
        }
        if (signal?.aborted) return
        modelReceivedScreen(e.id)
        recorder.seal()
        history.push({ papel: 'assistente', texto: r.texto, chamadas: r.chamadas, replay: r.replay })
        save({ tokens: r.uso })

        if (r.stopped) {
          const message = tr.t('roda.respostaInterrompida')
          fail(message, { tipo: 'error', texto: message }, r.texto)
          return
        }

        cutConsecutive = r.cut ? cutConsecutive + 1 : 0
        if ((r.cut && !r.chamadas.length) || cutConsecutive >= MAX_CUT_REPLIES) {
          const message = tr.t('roda.respostaCortada')
          const error: Part = { tipo: 'error', texto: message, codigo: 'reply_cut' }
          fail(message, error, r.texto, ...this.cutParts(e, agent, steps))
          return
        }

        if (!r.chamadas.length) {
          this.conclude(e, agent, r.texto, steps, parts)
          save({ estado: 'ready' })
          return
        }

        const results: Result[] = []
        const pending: { c: Call; v: Verdict }[] = []
        const waiting: Id[] = []
        const layers = {
          ...layersOf(agent, ws, agent.setorId ? db.department(agent.setorId) : null, kit),
          outsideOrigin: e.outsideOrigin,
        }
        for (const c of r.chamadas) {
          const broken = Boolean(r.cut || c.invalid)
          const f = broken ? undefined : find(c.nome)
          const v = f ? decideIn(language, actionOf(f, c.argumentos), layers) : null
          const asks =
            f &&
            v?.decisao === 'perguntar' &&
            !(
              this.trabalhoLiberado.has(e.id) &&
              v.liberavel &&
              !f.pedePessoa &&
              !isIrreversible(actionOf(f, c.argumentos))
            )
          const see =
            f && v?.verificar && v.decisao !== 'negar' && !asks
              ? await this.verify(agent, ws, e, f, c, (usage) => save({ tokens: usage }))
              : null
          if (broken) {
            results.push({ chamadaId: c.id, nome: c.nome, conteudo: notRun(Boolean(r.cut)), erro: true })
          } else if (f && v?.decisao === 'negar') {
            steps = [
              ...steps,
              {
                texto: tr.t('roda.bloqueado', { titulo: titleOf(f, c.argumentos, language) }),
                estado: 'falhou',
                em: now(),
              },
            ]
            results.push({
              chamadaId: c.id,
              nome: c.nome,
              conteudo: `Blocked by the autonomy policy (${v.motivo}). Do not try again or work around it; tell the person what was left missing.`,
              erro: true,
            })
          } else if (asks && v) pending.push({ c, v })
          else if (see?.unanswered && v)
            pending.push({ c, v: { ...v, decisao: 'perguntar', motivo: see.motivo, liberavel: false } })
          else if (f && v && see && !see.permitir) {
            rejected++
            blockedConsecutive++
            if (blockedConsecutive >= MAX_CONSECUTIVE_BLOCKS || rejected >= MAX_BLOCKS) {
              pending.push({
                c,
                v: {
                  decisao: 'perguntar',
                  motivo: tr.t('roda.verificadorBarrouVezes', {
                    n: blockedConsecutive,
                    motivo: see.motivo,
                  }),
                  origem: v.origem,
                  liberavel: false,
                },
              })
              blockedConsecutive = 0
            } else {
              steps = [
                ...steps,
                {
                  texto: tr.t('roda.barradoVerificador', { titulo: titleOf(f, c.argumentos, language) }),
                  estado: 'falhou',
                  em: now(),
                },
              ]
              results.push({
                chamadaId: c.id,
                nome: c.nome,
                conteudo: `The auto-mode verifier blocked this action: ${see.motivo}. Look for a safer way that fulfills the request; if there is none, tell the person what you need from them.`,
                erro: true,
              })
            }
          } else {
            if (v?.verificar) blockedConsecutive = 0
            const res = await execute(c)
            if (res.aguarda) waiting.push(res.aguarda)
            else results.push(res)
          }
        }
        history.push({ papel: 'ferramenta', resultados: results })

        if (waiting.length && !pending.length) {
          if (r.texto || parts.length) this.post(e, agent, r.texto, parts.splice(0))
          save({ estado: 'waiting' })
          this.state(ws.id, agent.id, 'working', this.waitingWho(waiting, language))
          this.resumeReadyIf(e.id)
          return
        }

        if (pending.length) {
          const fresh: Part[] = []
          for (const { c, v } of pending) {
            const f = find(c.nome)
            if (!f) continue
            const app = db.createApproval({
              workspaceId: ws.id,
              execucaoId: e.id,
              agenteId: agent.id,
              conversaId: e.conversaId,
              ferramenta: c.nome,
              argumentos: c.argumentos,
              chamadaId: c.id,
              titulo: titleOf(f, c.argumentos, language),
              resumo: summaryOf(c, language),
              risco: f.risco(c.argumentos),
              motivo: v.motivo,
              liberavel: v.liberavel,
              irreversivel: isIrreversible(actionOf(f, c.argumentos)),
            })
            if (f.impressao) this.impressaoDoPedido.set(app.id, f.impressao)
            fresh.push({ tipo: 'approval', aprovacaoId: app.id })
            this.notify(ws.id, { tipo: 'aprovacao', aprovacao: app })
            steps = [...steps, { texto: titleOf(f, c.argumentos, language), estado: 'esperando', em: now() }]
          }
          const text = r.texto || requestText(fresh.length, titleFor(pending.at(-1)?.c), language)
          this.post(e, agent, text, [...parts.splice(0), ...fresh])
          const waited = save({ estado: 'waiting' })
          if (waited) this.delegationMark(waited, 'needs_info')
          this.state(
            ws.id,
            agent.id,
            'waiting',
            pending.length === 1
              ? titleFor(pending[0]?.c)
              : tr.t('roda.acoesParaAprovar', { n: pending.length }),
          )
          return
        }
      }
      throw new Error(tr.t('roda.limiteDeVoltas'))
    } catch (error) {
      if (signal?.aborted) return
      const rawMsg = (error as Error).message
      const msg = hideSecrets(agent.id, readableError(rawMsg))
      if (error instanceof AccountError) {
        const safe = error.masked((t) => hideSecrets(agent.id, t))
        logRaw(this.log, safe, runFields(e))
        this.o.registraErro?.(
          ws.id,
          {
            tipo: `provedor.${error.codigo}`,
            mensagem: redact(safe.bruto).replace(/\s+/g, ' ').slice(0, 500),
          },
          `${error.provedor} de ${agent.nome}`,
        )
      }
      if (
        error instanceof AccountError &&
        (error.codigo === 'conta_desconectada' || error.codigo === 'login_expirado') &&
        e.tentativas < ACCOUNT_WAITS
      ) {
        const notice = tr.t('roda.contaDesconectada', { provedor: error.provedor })
        steps = [...steps, { texto: notice, estado: 'esperando', em: now() }]
        save({
          estado: 'queued',
          erro: notice,
          tentativas: e.tentativas + 1,
          tentarEm: now() + 2 * 60_000,
        })
        if (e.tentativas === 0 && !e.rotinaId && !this.withoutPerson(e))
          this.post(e, agent, notice, [...parts.splice(0), waitingPart(error, agent, notice)])
        this.state(ws.id, agent.id, 'working', tr.t('roda.esperandoConta'))
        return
      }
      if (
        error instanceof AccountError &&
        ((error.codigo === 'limite_esgotado' && e.tentativas < MAX_ATTEMPTS) ||
          (error.codigo === 'falha_do_provedor' && e.tentativas < 1))
      ) {
        const limit = error.codigo === 'limite_esgotado'
        const rollback = limit
          ? Math.max(error.voltaEm ?? now() + 30 * 60_000, now()) + 60_000
          : now() + 30_000
        const asWhen = languageWhen(rollback, ws.ajustes.fuso, language)
        const notice = limit
          ? tr.t('roda.limiteContaProvedor', { provedor: error.provedor, quando: asWhen })
          : tr.t('roda.provedorParou', { provedor: error.provedor })
        steps = [...steps, { texto: notice, estado: 'esperando', em: now() }]
        save({ estado: 'queued', erro: notice, tentativas: e.tentativas + 1, tentarEm: rollback })
        if (limit && e.tentativas === 0)
          this.post(e, agent, notice, [...parts.splice(0), waitingPart(error, agent, notice, rollback)])
        const activity = limit ? tr.t('roda.voltaQuando', { quando: asWhen }) : tr.t('roda.tentandoDeNovo')
        this.state(ws.id, agent.id, limit ? 'sleeping' : 'working', activity)
        return
      }
      if (!(error instanceof AccountError) && TEMPORARY.test(rawMsg) && e.tentativas < MAX_ATTEMPTS) {
        const wait = Math.min(15_000 * 2 ** e.tentativas, 300_000) + Math.floor(Math.random() * 3000)
        steps = [
          ...steps,
          {
            texto: tr.t('roda.falhaTemporariaTento', {
              motivo: msg.slice(0, 60),
              seg: Math.round(wait / 1000),
            }),
            estado: 'esperando',
            em: now(),
          },
        ]
        save({ estado: 'queued', erro: msg, tentativas: e.tentativas + 1, tentarEm: now() + wait })
        this.state(ws.id, agent.id, 'working', tr.t('roda.tentandoDeNovo'))
        return
      }
      const errorPart: Part =
        error instanceof AccountError
          ? failedPart(error, agent, e, !this.withoutPerson(e), ws.ajustes.fuso, language)
          : { tipo: 'error', texto: msg }
      fail(msg, errorPart)
    } finally {
      recorder.drop()
      if (tokenBridge) this.pontes.delete(tokenBridge)
    }
  }
}
