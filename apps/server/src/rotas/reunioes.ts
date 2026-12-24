import { pastaDoAgente } from '@broto/engine'
import {
  type EventSchedule,
  type Id,
  MEETING_AUDIO_DAYS,
  MEETING_MODELS,
  MEETING_NOTICE_BEFORE_MS,
  type Meeting,
  type MeetingAudio,
  type MeetingModel,
  type MeetingSnippet,
  type SituationSchedule,
  SNIPPET_ATTEMPTS,
  type SummaryBefore,
  type Workspace,
} from '@broto/types'
import type { Context } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'
import { AgendaDesligada, AgendaGoogle, ehReuniao, type LigacaoGoogle } from '../agendaGoogle'
import { apagaAudios, guardaAudio, leAudio } from '../audiosDeReuniao'
import { Falha } from '../falha'
import type { RouteContext } from '../http/context'
import { personLanguage, tr, translateInLanguage, trError } from '../http/language'
import { body, RequestError, type Vars } from '../http/request'
import { listAcceptingOld } from '../http/schemas'
import {
  corrigeNome,
  cruzam,
  extraiAcoes,
  leResumoAntes,
  marcaAcaoNoResumo,
  materialDaReuniao,
  materialDeVarias,
  notasDoResumoAntes,
  pedidoAntesDaReuniao,
  pedidoDePergunta,
  pedidoDeResumo,
  resumoSemIa,
  separaTitulo,
  sistemaAntesDaReuniao,
  sistemaDaPergunta,
  sistemaDoResumo,
  sistemaMudaNotas,
  transcricaoEmTexto,
} from '../reunioes'
import { contextoDoLado, limpaTranscricao, tiraEco, valeTrocar } from '../transcricaoDaReuniao'

export function rotas({
  app,
  w,
  cfg,
  db,
  cifra,
  log,
  avisa,
  motor,
  voz,
  relogios,
  agendaGoogle,
  seguro,
}: RouteContext) {
  const agenda =
    agendaGoogle ??
    new AgendaGoogle({
      clienteId: cfg.GOOGLE_CLIENT_ID,
      segredo: cfg.GOOGLE_CLIENT_SECRET,
      publicUrl: cfg.PUBLIC_URL,
    })
  const segredoAgenda = (pessoaId: Id) => `agenda-google:${pessoaId}`
  const cookieAgenda = (state: string) => `broto_agenda_${state.slice(0, 10)}`
  const ligacaoDe = async (wsId: Id, pessoaId: Id): Promise<LigacaoGoogle | null> => {
    const v = db.secret(wsId, segredoAgenda(pessoaId))
    if (!v) return null
    try {
      return JSON.parse(await cifra.decifra(v)) as LigacaoGoogle
    } catch {
      return null
    }
  }

  app.get('/api/calendar/google/callback', async (c) => {
    const state = c.req.query('state') ?? ''
    const preso = state ? (getCookie(c, cookieAgenda(state)) ?? '') : ''
    if (state) deleteCookie(c, cookieAgenda(state), { path: '/api/calendar' })
    const erro = (ws: string | null, m: string) =>
      c.redirect(ws ? `/w/${ws}/reunioes?agenda=erro&motivo=${encodeURIComponent(m)}` : '/')
    if (!state || preso !== state) return erro(null, tr(c, 'The connection expired.'))
    const code = c.req.query('code')
    const ondeVolta = agenda.ondeVolta(state)
    try {
      if (!code)
        throw new Falha(
          c.req.query('error') === 'access_denied'
            ? 'You did not authorize the calendar.'
            : 'Google refused the connection.',
        )
      const { workspaceId, pessoaId, ligacao } = await agenda.termina(state, code)
      db.saveSecret(workspaceId, segredoAgenda(pessoaId), await cifra.cifra(JSON.stringify(ligacao)))
      db.register({
        workspaceId,
        tipo: 'agenda.ligada',
        atorTipo: 'person',
        atorId: pessoaId,
        resumo: 'Connected Google Calendar to Meetings',
        dados: {},
      })
      return c.redirect(`/w/${workspaceId}/reunioes?agenda=ligada`)
    } catch (e) {
      log.warn('Google calendar did not connect', { erro: String(e) })
      return erro(ondeVolta, trError(c, e))
    }
  })

  const transcricaoDaReuniao = (r: Meeting) =>
    transcricaoEmTexto(db.snippetsOf(r.id), db.person(r.pessoaId)?.nome ?? 'Eu')
  const resumosAntes = new Map<string, { ate: number; resumo: SummaryBefore | null }>()

  const minhaReuniao = (c: Context<{ Variables: Vars }>) => {
    const r = db.meeting(c.req.param('id') ?? '')
    if (!r || r.workspaceId !== c.get('workspace').id || r.pessoaId !== c.get('pessoa').id)
      throw new RequestError(404, 'Meeting not found.')
    return r
  }
  const pedeAoPrincipal = async (ws: Workspace, sistema: string, texto: string): Promise<string | null> => {
    const agente = ws.ajustes.principalId ? db.agent(ws.ajustes.principalId) : null
    if (!agente || agente.provedor === 'demo') return null
    const r = await motor.provider(agente).responde({
      sistema,
      leve: true,
      turnos: [{ papel: 'usuario', texto }],
      ferramentas: [],
      modelo: agente.modelo,
      esforco: 'low',
      pasta: pastaDoAgente(cfg.DATA_DIR, agente.id),
    })
    return r.texto.trim()
  }
  const resumindoReuniao = new Set<Id>()
  const resumeReuniao = async (wsId: Id, id: Id) => {
    if (resumindoReuniao.has(id)) return
    resumindoReuniao.add(id)
    try {
      const r = db.meeting(id)
      const ws = db.workspace(wsId)
      if (!r || !ws) return
      const nome = db.person(r.pessoaId)?.nome ?? 'Eu'
      await tentaPendentes(id).catch(() => {})
      const trechos = db.snippetsOf(id)
      const trDono = (texto: string) => translateInLanguage(personLanguage(db.person(r.pessoaId)), texto)
      const muda = (d: Parameters<typeof db.changeMeeting>[1]) => {
        const nova = db.changeMeeting(id, d)
        if (nova) avisa(wsId, { tipo: 'reuniao', reuniao: nova })
      }
      if (!trechos.length && !r.notas.trim())
        return muda({ estado: 'failed', erro: trDono('Nothing was said or noted in this meeting.') })
      try {
        const texto = await pedeAoPrincipal(
          ws,
          sistemaDoResumo(r.modelo, personLanguage(db.person(r.pessoaId))),
          pedidoDeResumo(r, trechos, nome, db.voiceDictionary(wsId)),
        )
        if (texto === null)
          return muda({ estado: 'ready', erro: null, resumo: resumoSemIa(r, trechos, nome) })
        const { resumo, titulo } = separaTitulo(texto)
        if (!resumo) throw new Error('empty summary')
        const automatico = /^(Reunião de|Meeting on) \d{2}\/\d{2}/.test(r.titulo)
        db.saveSummary(id, r.modelo, resumo)
        db.swapMeetingActions(r, extraiAcoes(resumo))
        muda({ estado: 'ready', erro: null, resumo, ...(titulo && automatico ? { titulo } : {}) })
      } catch (e) {
        log.warn('meeting summary failed', { erro: String(e) })
        muda({ estado: 'failed', erro: trDono('The AI could not write the summary. Try again.') })
      }
    } finally {
      resumindoReuniao.delete(id)
    }
  }

  const eventosDaPessoa = async (wsId: Id, pessoaId: Id): Promise<EventSchedule[]> => {
    const l = await ligacaoDe(wsId, pessoaId)
    if (!l || !agenda.disponivel) return []
    return agenda.eventos(l).catch(() => [])
  }

  w.get('/calendar', async (c) => {
    const ws = c.get('workspace')
    const pessoa = c.get('pessoa')
    const l = await ligacaoDe(ws.id, pessoa.id)
    const base: SituationSchedule = {
      disponivel: agenda.disponivel,
      conectada: Boolean(l),
      email: l?.email || null,
      eventos: [],
      erro: null,
    }
    if (!l || !agenda.disponivel) return c.json(base)
    try {
      const gravadas = new Map(
        db
          .meetingsOf(ws.id, pessoa.id, 100)
          .filter((r) => r.evento)
          .map((r) => [r.evento?.id, r.id]),
      )
      const eventos = (await agenda.eventos(l)).map((e) => ({ ...e, reuniaoId: gravadas.get(e.id) ?? null }))
      return c.json({ ...base, eventos })
    } catch (e) {
      return c.json({
        ...base,
        erro: e instanceof AgendaDesligada ? trError(c, e) : tr(c, 'The calendar did not respond just now.'),
      })
    }
  })

  w.post('/calendar/google/connect', async (c) => {
    if (!agenda.disponivel)
      throw new RequestError(409, 'This server does not have the Google app configured yet.')
    const { url, state } = await agenda.comeca(c.get('workspace').id, c.get('pessoa').id)
    setCookie(c, cookieAgenda(state), state, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: seguro,
      path: '/api/calendar',
      maxAge: 600,
    })
    return c.json({ url })
  })

  w.delete('/calendar/google', async (c) => {
    const ws = c.get('workspace')
    const pessoa = c.get('pessoa')
    const l = await ligacaoDe(ws.id, pessoa.id)
    if (l) await agenda.desliga(l)
    db.deleteSecret(ws.id, segredoAgenda(pessoa.id))
    return c.body(null, 204)
  })

  const jaAvisadas = new Map<string, number>()
  const avisaReunioesComecando = async (agora = Date.now()) => {
    if (!agenda.disponivel) return
    for (const [k, ate] of jaAvisadas) if (ate < agora) jaAvisadas.delete(k)
    for (const ws of db.allWorkspaces()) {
      const pessoas = db
        .secretNames(ws.id)
        .filter((n) => n.startsWith('agenda-google:'))
        .map((n) => n.slice('agenda-google:'.length))
      for (const pessoaId of pessoas) {
        const proximas = (await eventosDaPessoa(ws.id, pessoaId)).filter(
          (e) =>
            ehReuniao(e) && e.inicio - MEETING_NOTICE_BEFORE_MS <= agora && agora < e.inicio + 5 * 60_000,
        )
        if (!proximas.length) continue
        const gravadas = new Set(db.meetingsOf(ws.id, pessoaId, 50).map((r) => r.evento?.id))
        for (const evento of proximas) {
          const chave = `${ws.id}:${pessoaId}:${evento.id}:${evento.inicio}`
          if (jaAvisadas.has(chave) || gravadas.has(evento.id)) continue
          jaAvisadas.set(chave, evento.fim + 3_600_000)
          avisa(ws.id, { tipo: 'reuniao-comecando', pessoaId, evento })
        }
      }
    }
  }
  relogios.aCada(
    () => void avisaReunioesComecando().catch((e) => log.warn('meeting notice failed', { erro: String(e) })),
    30_000,
  )

  w.get('/meetings', (c) => c.json(db.meetingsOf(c.get('workspace').id, c.get('pessoa').id)))

  w.get('/calendar/:id/before', async (c) => {
    const ws = c.get('workspace')
    const pessoa = c.get('pessoa')
    const id = c.req.param('id')
    const chave = `${ws.id}:${pessoa.id}:${id}`
    const guardado = resumosAntes.get(chave)
    if (guardado && guardado.ate > Date.now()) return c.json(guardado.resumo)
    const ev = (await eventosDaPessoa(ws.id, pessoa.id)).find((e) => e.id === id)
    if (!ev) throw new RequestError(404, 'Event not found in your calendar.')
    const eu = pessoa.email.toLowerCase()
    const deles = new Set(ev.participantes.map((p) => p.email.toLowerCase()).filter((e) => e !== eu))
    const desde = Date.now() - 90 * 86_400_000
    const anteriores = db
      .meetingsOf(ws.id, pessoa.id, 300)
      .filter((r) => r.inicio >= desde && r.estado === 'ready' && (r.resumo || r.notas.trim()))
      .filter(
        (r) =>
          (ev.serie && r.serie === ev.serie) ||
          r.titulo.trim().toLowerCase() === ev.titulo.trim().toLowerCase() ||
          (r.evento?.participantes ?? []).some((p) => deles.has(p.email.toLowerCase())),
      )
      .slice(0, 5)
    let resumo: SummaryBefore | null = null
    if (anteriores.length) {
      const texto = await pedeAoPrincipal(
        ws,
        sistemaAntesDaReuniao(personLanguage(pessoa)),
        pedidoAntesDaReuniao(ev.titulo, anteriores),
      ).catch((e) => {
        log.warn('pre-meeting summary failed', { erro: String(e) })
        return null
      })
      const lido = texto ? leResumoAntes(texto) : null
      if (lido)
        resumo = { ...lido, de: anteriores.map((r) => ({ id: r.id, titulo: r.titulo, inicio: r.inicio })) }
    }
    resumosAntes.set(chave, { ate: Date.now() + 3_600_000, resumo })
    return c.json(resumo)
  })

  w.post('/meetings', async (c) => {
    const b = await body(
      c,
      z.object({ titulo: z.string().trim().min(1).max(200), eventoId: z.string().max(1024).optional() }),
    )
    const ws = c.get('workspace')
    const pessoa = c.get('pessoa')
    const ev = b.eventoId
      ? (await eventosDaPessoa(ws.id, pessoa.id)).find((e) => e.id === b.eventoId)
      : undefined
    const serie = ev?.serie ?? null
    const modelo = serie ? db.seriesModel(ws.id, pessoa.id, serie) : null
    const antes = ev ? resumosAntes.get(`${ws.id}:${pessoa.id}:${ev.id}`)?.resumo : null
    const r = db.createMeeting({
      workspaceId: ws.id,
      pessoaId: pessoa.id,
      titulo: ev?.titulo ?? b.titulo,
      inicio: Date.now(),
      evento: ev
        ? { id: ev.id, provedor: 'google', link: ev.link, participantes: ev.participantes, serie }
        : null,
      serie,
      ...(modelo && MEETING_MODELS.some((m) => m.id === modelo) ? { modelo: modelo as MeetingModel } : {}),
      ...(antes ? { notas: notasDoResumoAntes(antes) } : {}),
    })
    avisa(ws.id, { tipo: 'reuniao', reuniao: r })
    return c.json(r, 201)
  })

  w.get('/meetings/actions', (c) => c.json(db.openActions(c.get('workspace').id, c.get('pessoa').id)))

  const minhaAcao = (c: Context<{ Variables: Vars }>) => {
    const a = db.action(c.req.param('id') ?? '')
    if (!a || a.workspaceId !== c.get('workspace').id || a.pessoaId !== c.get('pessoa').id)
      throw new RequestError(404, 'Action not found.')
    return a
  }

  w.patch('/meetings/actions/:id', async (c) => {
    const a = minhaAcao(c)
    const b = await body(c, z.object({ feita: z.boolean() }))
    db.changeAction(a.id, { feita: b.feita })
    const r = db.meeting(a.reuniaoId)
    if (r?.resumo) {
      const nova = db.changeMeeting(r.id, { resumo: marcaAcaoNoResumo(r.resumo, a.texto, b.feita) })
      if (nova) avisa(r.workspaceId, { tipo: 'reuniao', reuniao: nova })
    }
    return c.json({ ...a, feita: b.feita })
  })

  w.post('/meetings/actions/:id/task', (c) => {
    const a = minhaAcao(c)
    const ws = c.get('workspace')
    if (a.tarefaId && db.task(a.tarefaId)) return c.json(db.task(a.tarefaId))
    const r = db.meeting(a.reuniaoId)
    const t = db.createTask({
      workspaceId: ws.id,
      titulo: a.texto.slice(0, 200),
      descricao: [
        `From the meeting "${r?.titulo ?? ''}".`,
        a.dono ? `Owner: ${a.dono}.` : '',
        a.prazo ? `Prazo: ${a.prazo}.` : '',
      ]
        .filter(Boolean)
        .join(' '),
      criadaPor: c.get('pessoa').id,
    })
    db.changeAction(a.id, { tarefaId: t.id })
    avisa(ws.id, { tipo: 'tarefa', tarefa: t })
    return c.json(t, 201)
  })

  w.get('/meetings/:id', (c) => {
    const r = minhaReuniao(c)
    return c.json({
      reuniao: r,
      trechos: db.snippetsOf(r.id),
      acoes: db.meetingActions(r.id),
      resumos: db.summariesOf(r.id),
    })
  })

  w.post('/meetings/:id/proposal', async (c) => {
    const r = minhaReuniao(c)
    if (!r.resumo) throw new RequestError(409, 'This meeting does not have AI notes yet.')
    const b = await body(c, z.object({ pedido: z.string().trim().min(1).max(500) }))
    const material = [
      '## Current notes',
      r.resumo,
      '',
      '## Transcript',
      transcricaoDaReuniao(r).slice(0, 60_000),
      '',
      '## The request',
      b.pedido,
    ].join('\n')
    try {
      const texto = await pedeAoPrincipal(
        c.get('workspace'),
        sistemaMudaNotas(personLanguage(c.get('pessoa'))),
        material,
      )
      if (!texto?.trim())
        throw new RequestError(409, 'To change the notes, connect an AI provider in Settings › AI and usage.')
      return c.json({ texto: texto.trim() })
    } catch (e) {
      if (e instanceof RequestError) throw e
      log.warn('notes proposal failed', { erro: String(e) })
      throw new RequestError(502, 'The AI did not respond just now. Try again.')
    }
  })

  w.post('/meetings/:id/correct', async (c) => {
    const r = minhaReuniao(c)
    const b = await body(
      c,
      z.object({ de: z.string().trim().min(1).max(80), para: z.string().trim().min(1).max(80) }),
    )
    let trocas = 0
    for (const t of db.snippetsOf(r.id)) {
      const novo = corrigeNome(t.texto, b.de, b.para)
      if (novo !== t.texto) {
        db.changeSnippetText(t.id, novo)
        trocas++
      }
    }
    const nova = db.changeMeeting(r.id, {
      notas: corrigeNome(r.notas, b.de, b.para),
      ...(r.resumo ? { resumo: corrigeNome(r.resumo, b.de, b.para) } : {}),
    }) as Meeting
    db.putInDictionary(r.workspaceId, b.para)
    avisa(r.workspaceId, { tipo: 'reuniao', reuniao: nova })
    return c.json({ reuniao: nova, trechos: db.snippetsOf(r.id), trocas })
  })

  w.patch('/meetings/:id', async (c) => {
    const r = minhaReuniao(c)
    const b = await body(
      c,
      z.object({
        titulo: z.string().trim().min(1).max(200).optional(),
        notas: z.string().max(100_000).optional(),
        resumo: z.string().max(100_000).optional(),
      }),
    )
    const nova = db.changeMeeting(r.id, b) as Meeting
    if (b.resumo !== undefined) db.swapMeetingActions(r, extraiAcoes(b.resumo))
    avisa(r.workspaceId, { tipo: 'reuniao', reuniao: nova })
    return c.json(nova)
  })

  w.delete('/meetings/:id', (c) => {
    const r = minhaReuniao(c)
    db.deleteMeeting(r.id)
    apagaAudios(cfg.DATA_DIR, r.id)
    avisa(r.workspaceId, { tipo: 'reuniao', reuniao: r, removida: true })
    return c.body(null, 204)
  })

  const registraTexto = (r: Meeting, a: MeetingAudio, bruto: string) => {
    let texto = limpaTranscricao(bruto)
    if (!texto) {
      db.changeMeetingAudio(a.id, { estado: 'empty' })
      return null
    }
    const daHora = { inicioMs: a.inicioMs, fimMs: a.fimMs }
    const outros = db.snippetsOf(r.id).filter((t) => t.quem !== a.quem && cruzam(daHora, t))
    if (a.quem === 'eu' && outros.length) {
      const semEco = tiraEco(texto, outros.map((t) => t.texto).join(' '))
      if (!semEco) {
        db.changeMeetingAudio(a.id, { estado: 'done' })
        return null
      }
      texto = semEco
    }
    const trecho = db.createSnippet({
      reuniaoId: r.id,
      quem: a.quem,
      inicioMs: a.inicioMs,
      fimMs: a.fimMs,
      texto,
    })
    if (a.quem === 'outros') {
      const sistema = [trecho, ...outros.filter((t) => t.quem === 'outros')]
      for (const t of outros) {
        if (t.quem !== 'eu') continue
        const semEco = tiraEco(
          t.texto,
          sistema
            .filter((x) => cruzam(x, t))
            .map((x) => x.texto)
            .join(' '),
        )
        if (semEco === t.texto) continue
        db.deleteSnippet(t.id)
        avisa(r.workspaceId, {
          tipo: 'reuniao-trecho',
          reuniaoId: r.id,
          pessoaId: r.pessoaId,
          trecho: t,
          removido: true,
        })
        if (semEco) {
          const limpo = db.createSnippet({ ...t, texto: semEco })
          avisa(r.workspaceId, {
            tipo: 'reuniao-trecho',
            reuniaoId: r.id,
            pessoaId: r.pessoaId,
            trecho: limpo,
          })
        }
      }
    }
    db.changeMeetingAudio(a.id, { estado: 'done' })
    avisa(r.workspaceId, { tipo: 'reuniao-trecho', reuniaoId: r.id, pessoaId: r.pessoaId, trecho })
    return trecho
  }

  const motorPronto = (ws: Workspace): string | null => {
    const m = voz.motorDoWs(ws)
    if (!m)
      return 'Nothing transcribes voice in this space. Pick an engine in Settings › AI and usage › Voice.'
    if (m.tipo === 'local' && !voz.local.pronto(m.modelo))
      return 'The voice model is still downloading. Try again shortly.'
    return null
  }

  const emTranscricao = new Set<string>()
  const transcreveAudio = async (r: Meeting, a: MeetingAudio) => {
    const ws = db.workspace(r.workspaceId)
    if (!ws || emTranscricao.has(a.id)) return 'pendente' as const
    const bytes = leAudio(cfg.DATA_DIR, r.id, a.id)
    if (!bytes) {
      db.changeMeetingAudio(a.id, { estado: 'failed', erro: 'o arquivo sumiu' })
      return null
    }
    emTranscricao.add(a.id)
    try {
      const contexto = contextoDoLado(db.snippetsOf(r.id), a.quem, a.inicioMs)
      const texto = ((await voz.transcreve(ws, bytes, a.tipo, contexto)) ?? '').trim()
      return registraTexto(r, a, texto)
    } catch (e) {
      const tentativas = a.tentativas + 1
      log.warn('meeting segment failed', { erro: String(e), tentativas })
      db.changeMeetingAudio(a.id, {
        tentativas,
        erro: String(e).slice(0, 300),
        ...(tentativas >= SNIPPET_ATTEMPTS ? { estado: 'failed' as const } : {}),
      })
      return 'pendente' as const
    } finally {
      emTranscricao.delete(a.id)
    }
  }

  const tentaPendentes = async (soDa?: Id) => {
    const pendentes = soDa ? db.meetingAudios(soDa).filter((a) => a.estado === 'pending') : db.pendingAudios()
    for (const a of pendentes) {
      const r = db.meeting(a.reuniaoId)
      const ws = r && db.workspace(r.workspaceId)
      if (!r || !ws || motorPronto(ws)) continue
      await transcreveAudio(r, a)
    }
  }
  relogios.aCada(
    () => void tentaPendentes().catch((e) => log.warn('trechos pendentes falharam', { erro: String(e) })),
    60_000,
  )

  for (const r of db.meetingsIn('summarizing')) void resumeReuniao(r.workspaceId, r.id)

  const esqueceAudiosAntigos = () => {
    for (const id of db.meetingsWithOldAudio(Date.now() - MEETING_AUDIO_DAYS * 86_400_000)) {
      apagaAudios(cfg.DATA_DIR, id)
      db.forgetMeetingAudios(id)
    }
  }
  relogios.aCada(() => {
    try {
      esqueceAudiosAntigos()
    } catch (e) {
      log.warn('meeting audio cleanup failed', { erro: String(e) })
    }
  }, 6 * 3_600_000)

  w.post('/meetings/:id/excerpts', async (c) => {
    const r = minhaReuniao(c)
    const ws = c.get('workspace')
    if (r.estado !== 'recording') throw new RequestError(409, 'This meeting has already ended.')
    const q = z
      .object({
        quem: z.enum(['eu', 'outros']),
        inicio: z.coerce.number().int().min(0),
        fim: z.coerce.number().int().min(0),
      })
      .safeParse(c.req.query())
    if (!q.success || q.data.fim < q.data.inicio) throw new RequestError(400, 'Say who spoke and when.')
    const tipo = (c.req.header('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
    if (!tipo.startsWith('audio/')) throw new RequestError(415, 'Send the audio as audio/wav.')
    const semMotor = motorPronto(ws)
    if (semMotor) throw new RequestError(409, semMotor)
    const audio = new Uint8Array(await c.req.arrayBuffer())
    if (!audio.length) throw new RequestError(400, 'The audio was empty.')
    const a = db.createMeetingAudio({
      reuniaoId: r.id,
      quem: q.data.quem,
      inicioMs: q.data.inicio,
      fimMs: q.data.fim,
      tipo,
    })
    guardaAudio(cfg.DATA_DIR, r.id, a.id, audio)
    const trecho = await transcreveAudio(r, a)
    if (trecho === 'pendente') return c.json({ trecho: null, pendente: true }, 202)
    return c.json({ trecho }, trecho ? 201 : 200)
  })

  const retranscrevendo = new Set<string>()
  const retranscreve = async (r: Meeting) => {
    const ws = db.workspace(r.workspaceId)
    if (!ws) return
    const trDono = (texto: string) => translateInLanguage(personLanguage(db.person(r.pessoaId)), texto)
    const fim = (trechos: MeetingSnippet[] | null, motivo?: string) =>
      avisa(r.workspaceId, {
        tipo: 'reuniao-transcricao',
        reuniaoId: r.id,
        pessoaId: r.pessoaId,
        trechos,
        ...(motivo ? { motivo } : {}),
      })
    try {
      const audios = db.meetingAudios(r.id).filter((a) => a.estado !== 'pending')
      const novos: Omit<MeetingSnippet, 'id'>[] = []
      for (const a of audios) {
        const bytes = leAudio(cfg.DATA_DIR, r.id, a.id)
        if (!bytes) continue
        const contexto = contextoDoLado(novos, a.quem, a.inicioMs)
        const texto = limpaTranscricao(((await voz.transcreve(ws, bytes, a.tipo, contexto)) ?? '').trim())
        if (texto) novos.push({ reuniaoId: r.id, quem: a.quem, inicioMs: a.inicioMs, fimMs: a.fimMs, texto })
      }
      const limpos = novos.flatMap((t) => {
        if (t.quem !== 'eu') return [t]
        const sistema = novos.filter((x) => x.quem === 'outros' && cruzam(x, t))
        if (!sistema.length) return [t]
        const semEco = tiraEco(t.texto, sistema.map((x) => x.texto).join(' '))
        return semEco ? [{ ...t, texto: semEco }] : []
      })
      const antigos = db.snippetsOf(r.id)
      if (!valeTrocar(antigos, limpos))
        return fim(
          null,
          trDono('The new transcript came out much smaller than the old one: the old one was kept.'),
        )
      for (const t of antigos) db.deleteSnippet(t.id)
      const criados = limpos.map((t) => db.createSnippet(t))
      fim(criados)
    } catch (e) {
      log.warn('redoing the transcript failed', { erro: String(e) })
      fim(null, trDono('The voice engine did not respond. The old transcript was kept.'))
    } finally {
      retranscrevendo.delete(r.id)
    }
  }
  w.post('/meetings/:id/retranscribe', (c) => {
    const r = minhaReuniao(c)
    if (r.estado === 'recording')
      throw new RequestError(409, 'End the meeting before redoing the transcript.')
    const semMotor = motorPronto(c.get('workspace'))
    if (semMotor) throw new RequestError(409, semMotor)
    if (!db.meetingAudios(r.id).length)
      throw new RequestError(409, "This meeting's audio is no longer stored.")
    if (!retranscrevendo.has(r.id)) {
      retranscrevendo.add(r.id)
      void retranscreve(r)
    }
    return c.json({ ok: true }, 202)
  })

  w.post('/meetings/:id/finish', (c) => {
    const r = minhaReuniao(c)
    if (r.estado !== 'recording') return c.json(r)
    const nova = db.changeMeeting(r.id, { estado: 'summarizing', fim: Date.now(), erro: null }) as Meeting
    avisa(r.workspaceId, { tipo: 'reuniao', reuniao: nova })
    void resumeReuniao(r.workspaceId, r.id)
    return c.json(nova)
  })

  const esquemaPergunta = z.object({
    pergunta: z.string().trim().min(1).max(2000),
    historico: z
      .array(z.object({ pergunta: z.string().max(2000), resposta: z.string().max(20_000) }))
      .max(10)
      .default([]),
  })
  const responde = async (c: Context<{ Variables: Vars }>, material: string) => {
    const b = await body(c, esquemaPergunta)
    try {
      const resposta = await pedeAoPrincipal(
        c.get('workspace'),
        sistemaDaPergunta(personLanguage(c.get('pessoa'))),
        pedidoDePergunta(material, b.historico, b.pergunta),
      )
      return c.json({
        pergunta: b.pergunta,
        resposta:
          resposta ?? tr(c, 'To ask about meetings, connect an AI provider in Settings › AI and usage.'),
      })
    } catch (e) {
      log.warn('meeting question failed', { erro: String(e) })
      throw new RequestError(502, 'The AI did not respond just now. Try again.')
    }
  }
  w.post('/meetings/:id/ask', (c) => {
    const r = minhaReuniao(c)
    return responde(c, materialDaReuniao(r, db.snippetsOf(r.id), c.get('pessoa').nome))
  })
  w.post('/meetings/ask', (c) =>
    responde(
      c,
      materialDeVarias(
        db.meetingsOf(c.get('workspace').id, c.get('pessoa').id, 30).filter((r) => r.estado !== 'recording'),
      ),
    ),
  )

  w.post('/meetings/:id/summarize', async (c) => {
    const r = minhaReuniao(c)
    if (r.estado === 'recording') throw new RequestError(409, 'End the meeting before the summary.')
    if (resumindoReuniao.has(r.id)) return c.json(r)
    const b = await body(
      c,
      z.object({
        modelo: listAcceptingOld(
          'meetings.model',
          MEETING_MODELS.map((m) => m.id) as [MeetingModel, ...MeetingModel[]],
        ).optional(),
      }),
    ).catch(() => ({ modelo: undefined }))
    if (b.modelo && r.serie) db.saveSeriesModel(r.workspaceId, r.pessoaId, r.serie, b.modelo)
    const nova = db.changeMeeting(r.id, {
      estado: 'summarizing',
      erro: null,
      ...(b.modelo ? { modelo: b.modelo } : {}),
    }) as Meeting
    avisa(r.workspaceId, { tipo: 'reuniao', reuniao: nova })
    void resumeReuniao(r.workspaceId, r.id)
    return c.json(nova)
  })

  return { avisaReunioesComecando }
}
