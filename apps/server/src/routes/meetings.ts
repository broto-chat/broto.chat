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
import { Failure } from '../failure'
import { CalendarDisabled, GoogleCalendar, type GoogleCall, isMeeting } from '../googleCalendar'
import type { RouteContext } from '../http/context'
import { personLanguage, tr, translateInLanguage, trError } from '../http/language'
import { body, RequestError, type Vars } from '../http/request'
import { listAcceptingOld } from '../http/schemas'
import { keepReason } from '../http/screenNotice'
import { deleteAudios, readAudio, saveAudio } from '../meetingAudios'
import {
  cruzam,
  extractActions,
  fixName,
  meetingMaterial,
  meetingRequestBefore,
  meetingSystemBefore,
  questionRequest,
  questionSystem,
  readSummaryBefore,
  severalMaterial,
  splitTitle,
  summaryActionMark,
  summaryBeforeNotes,
  summaryRequest,
  summarySystem,
  summaryWithoutAi,
  systemChangeNotes,
  textTranscript,
} from '../meetings'
import { clearTranscript, sideContext, stripEcho, worthRotating } from '../meetingTranscript'

export function meetingsRoutes({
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
  const schedule =
    agendaGoogle ??
    new GoogleCalendar({
      clienteId: cfg.GOOGLE_CLIENT_ID,
      segredo: cfg.GOOGLE_CLIENT_SECRET,
      publicUrl: cfg.PUBLIC_URL,
    })
  const calendarSecret = (personId: Id) => `agenda-google:${personId}`
  const calendarCookie = (state: string) => `broto_agenda_${state.slice(0, 10)}`
  const callOf = async (wsId: Id, personId: Id): Promise<GoogleCall | null> => {
    const v = db.secret(wsId, calendarSecret(personId))
    if (!v) return null
    try {
      return JSON.parse(await cifra.decifra(v)) as GoogleCall
    } catch {
      return null
    }
  }

  app.get('/api/calendar/google/callback', async (c) => {
    const state = c.req.query('state') ?? ''
    const stuck = state ? (getCookie(c, calendarCookie(state)) ?? '') : ''
    if (state) deleteCookie(c, calendarCookie(state), { path: '/api/calendar' })
    const error = (ws: string | null, m: string) => {
      if (!ws) return c.redirect('/')
      keepReason(c, m, seguro)
      return c.redirect(`/w/${ws}/reunioes?agenda=erro`)
    }
    if (!state || stuck !== state) return error(null, tr(c, 'The connection expired.'))
    const code = c.req.query('code')
    const returnTo = schedule.returnTo(state)
    try {
      if (!code)
        throw new Failure(
          c.req.query('error') === 'access_denied'
            ? 'You did not authorize the calendar.'
            : 'Google refused the connection.',
        )
      const { workspaceId, pessoaId, ligacao } = await schedule.finish(state, code)
      db.saveSecret(workspaceId, calendarSecret(pessoaId), await cifra.cifra(JSON.stringify(ligacao)))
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
      return error(returnTo, trError(c, e))
    }
  })

  const meetingTranscript = (r: Meeting) =>
    textTranscript(db.snippetsOf(r.id), db.person(r.pessoaId)?.nome ?? 'Eu')
  const summariesBefore = new Map<string, { ate: number; resumo: SummaryBefore | null }>()

  const myMeeting = (c: Context<{ Variables: Vars }>) => {
    const r = db.meeting(c.req.param('id') ?? '')
    if (!r || r.workspaceId !== c.get('workspace').id || r.pessoaId !== c.get('pessoa').id)
      throw new RequestError(404, 'Meeting not found.')
    return r
  }
  const requestOnMain = async (ws: Workspace, system: string, text: string): Promise<string | null> => {
    const agent = ws.ajustes.principalId ? db.agent(ws.ajustes.principalId) : null
    if (!agent || agent.provedor === 'demo') return null
    const r = await motor.provider(agent).responde({
      sistema: system,
      leve: true,
      turnos: [{ papel: 'usuario', texto: text }],
      ferramentas: [],
      modelo: agent.modelo,
      esforco: 'low',
      pasta: pastaDoAgente(cfg.DATA_DIR, agent.id),
    })
    return r.texto.trim()
  }
  const summarizingMeeting = new Set<Id>()
  const summarizeMeeting = async (wsId: Id, id: Id) => {
    if (summarizingMeeting.has(id)) return
    summarizingMeeting.add(id)
    try {
      const r = db.meeting(id)
      const ws = db.workspace(wsId)
      if (!r || !ws) return
      const name = db.person(r.pessoaId)?.nome ?? 'Eu'
      await tryPending(id).catch(() => {})
      const snippets = db.snippetsOf(id)
      const trOwner = (text: string) => translateInLanguage(personLanguage(db.person(r.pessoaId)), text)
      const change = (d: Parameters<typeof db.changeMeeting>[1]) => {
        const fresh = db.changeMeeting(id, d)
        if (fresh) avisa(wsId, { tipo: 'reuniao', reuniao: fresh })
      }
      if (!snippets.length && !r.notas.trim())
        return change({ estado: 'failed', erro: trOwner('Nothing was said or noted in this meeting.') })
      try {
        const text = await requestOnMain(
          ws,
          summarySystem(r.modelo, personLanguage(db.person(r.pessoaId))),
          summaryRequest(r, snippets, name, db.voiceDictionary(wsId)),
        )
        if (text === null)
          return change({ estado: 'ready', erro: null, resumo: summaryWithoutAi(r, snippets, name) })
        const { resumo, titulo } = splitTitle(text)
        if (!resumo) throw new Error('empty summary')
        const automatico = /^(Reunião de|Meeting on) \d{2}\/\d{2}/.test(r.titulo)
        db.saveSummary(id, r.modelo, resumo)
        db.swapMeetingActions(r, extractActions(resumo))
        change({ estado: 'ready', erro: null, resumo, ...(titulo && automatico ? { titulo } : {}) })
      } catch (e) {
        log.warn('meeting summary failed', { erro: String(e) })
        change({ estado: 'failed', erro: trOwner('The AI could not write the summary. Try again.') })
      }
    } finally {
      summarizingMeeting.delete(id)
    }
  }

  const personEvents = async (wsId: Id, personId: Id): Promise<EventSchedule[]> => {
    const l = await callOf(wsId, personId)
    if (!l || !schedule.disponivel) return []
    return schedule.events(l).catch(() => [])
  }

  w.get('/calendar', async (c) => {
    const ws = c.get('workspace')
    const person = c.get('pessoa')
    const l = await callOf(ws.id, person.id)
    const base: SituationSchedule = {
      disponivel: schedule.disponivel,
      conectada: Boolean(l),
      email: l?.email || null,
      eventos: [],
      erro: null,
    }
    if (!l || !schedule.disponivel) return c.json(base)
    try {
      const gravadas = new Map(
        db
          .meetingsOf(ws.id, person.id, 100)
          .filter((r) => r.evento)
          .map((r) => [r.evento?.id, r.id]),
      )
      const events = (await schedule.events(l)).map((e) => ({ ...e, reuniaoId: gravadas.get(e.id) ?? null }))
      return c.json({ ...base, eventos: events })
    } catch (e) {
      return c.json({
        ...base,
        erro: e instanceof CalendarDisabled ? trError(c, e) : tr(c, 'The calendar did not respond just now.'),
      })
    }
  })

  w.post('/calendar/google/connect', async (c) => {
    if (!schedule.disponivel)
      throw new RequestError(409, 'This server does not have the Google app configured yet.')
    const { url, state } = await schedule.start(c.get('workspace').id, c.get('pessoa').id)
    setCookie(c, calendarCookie(state), state, {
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
    const person = c.get('pessoa')
    const l = await callOf(ws.id, person.id)
    if (l) await schedule.disable(l)
    db.deleteSecret(ws.id, calendarSecret(person.id))
    return c.body(null, 204)
  })

  const notifiedAlready = new Map<string, number>()
  const notifyStartingMeetings = async (now = Date.now()) => {
    if (!schedule.disponivel) return
    for (const [k, until] of notifiedAlready) if (until < now) notifiedAlready.delete(k)
    for (const ws of db.allWorkspaces()) {
      const people = db
        .secretNames(ws.id)
        .filter((n) => n.startsWith('agenda-google:'))
        .map((n) => n.slice('agenda-google:'.length))
      for (const personId of people) {
        const next = (await personEvents(ws.id, personId)).filter(
          (e) => isMeeting(e) && e.inicio - MEETING_NOTICE_BEFORE_MS <= now && now < e.inicio + 5 * 60_000,
        )
        if (!next.length) continue
        const gravadas = new Set(db.meetingsOf(ws.id, personId, 50).map((r) => r.evento?.id))
        for (const event of next) {
          const key = `${ws.id}:${personId}:${event.id}:${event.inicio}`
          if (notifiedAlready.has(key) || gravadas.has(event.id)) continue
          notifiedAlready.set(key, event.fim + 3_600_000)
          avisa(ws.id, { tipo: 'reuniao-comecando', pessoaId: personId, evento: event })
        }
      }
    }
  }
  relogios.aCada(
    () => void notifyStartingMeetings().catch((e) => log.warn('meeting notice failed', { erro: String(e) })),
    30_000,
  )

  w.get('/meetings', (c) => c.json(db.meetingsOf(c.get('workspace').id, c.get('pessoa').id)))

  w.get('/calendar/:id/before', async (c) => {
    const ws = c.get('workspace')
    const person = c.get('pessoa')
    const id = c.req.param('id')
    const key = `${ws.id}:${person.id}:${id}`
    const saved = summariesBefore.get(key)
    if (saved && saved.ate > Date.now()) return c.json(saved.resumo)
    const ev = (await personEvents(ws.id, person.id)).find((e) => e.id === id)
    if (!ev) throw new RequestError(404, 'Event not found in your calendar.')
    const eu = person.email.toLowerCase()
    const deles = new Set(ev.participantes.map((p) => p.email.toLowerCase()).filter((e) => e !== eu))
    const since = Date.now() - 90 * 86_400_000
    const previous = db
      .meetingsOf(ws.id, person.id, 300)
      .filter((r) => r.inicio >= since && r.estado === 'ready' && (r.resumo || r.notas.trim()))
      .filter(
        (r) =>
          (ev.serie && r.serie === ev.serie) ||
          r.titulo.trim().toLowerCase() === ev.titulo.trim().toLowerCase() ||
          (r.evento?.participantes ?? []).some((p) => deles.has(p.email.toLowerCase())),
      )
      .slice(0, 5)
    let summary: SummaryBefore | null = null
    if (previous.length) {
      const text = await requestOnMain(
        ws,
        meetingSystemBefore(personLanguage(person)),
        meetingRequestBefore(ev.titulo, previous),
      ).catch((e) => {
        log.warn('pre-meeting summary failed', { erro: String(e) })
        return null
      })
      const read = text ? readSummaryBefore(text) : null
      if (read)
        summary = { ...read, de: previous.map((r) => ({ id: r.id, titulo: r.titulo, inicio: r.inicio })) }
    }
    summariesBefore.set(key, { ate: Date.now() + 3_600_000, resumo: summary })
    return c.json(summary)
  })

  w.post('/meetings', async (c) => {
    const b = await body(
      c,
      z.object({ titulo: z.string().trim().min(1).max(200), eventoId: z.string().max(1024).optional() }),
    )
    const ws = c.get('workspace')
    const person = c.get('pessoa')
    const ev = b.eventoId
      ? (await personEvents(ws.id, person.id)).find((e) => e.id === b.eventoId)
      : undefined
    const series = ev?.serie ?? null
    const model = series ? db.seriesModel(ws.id, person.id, series) : null
    const before = ev ? summariesBefore.get(`${ws.id}:${person.id}:${ev.id}`)?.resumo : null
    const r = db.createMeeting({
      workspaceId: ws.id,
      pessoaId: person.id,
      titulo: ev?.titulo ?? b.titulo,
      inicio: Date.now(),
      evento: ev
        ? { id: ev.id, provedor: 'google', link: ev.link, participantes: ev.participantes, serie: series }
        : null,
      serie: series,
      ...(model && MEETING_MODELS.some((m) => m.id === model) ? { modelo: model as MeetingModel } : {}),
      ...(before ? { notas: summaryBeforeNotes(before) } : {}),
    })
    avisa(ws.id, { tipo: 'reuniao', reuniao: r })
    return c.json(r, 201)
  })

  w.get('/meetings/actions', (c) => c.json(db.openActions(c.get('workspace').id, c.get('pessoa').id)))

  const myAction = (c: Context<{ Variables: Vars }>) => {
    const a = db.action(c.req.param('id') ?? '')
    if (!a || a.workspaceId !== c.get('workspace').id || a.pessoaId !== c.get('pessoa').id)
      throw new RequestError(404, 'Action not found.')
    return a
  }

  w.patch('/meetings/actions/:id', async (c) => {
    const a = myAction(c)
    const b = await body(c, z.object({ feita: z.boolean() }))
    db.changeAction(a.id, { feita: b.feita })
    const r = db.meeting(a.reuniaoId)
    if (r?.resumo) {
      const fresh = db.changeMeeting(r.id, { resumo: summaryActionMark(r.resumo, a.texto, b.feita) })
      if (fresh) avisa(r.workspaceId, { tipo: 'reuniao', reuniao: fresh })
    }
    return c.json({ ...a, feita: b.feita })
  })

  w.post('/meetings/actions/:id/task', (c) => {
    const a = myAction(c)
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
    const r = myMeeting(c)
    return c.json({
      reuniao: r,
      trechos: db.snippetsOf(r.id),
      acoes: db.meetingActions(r.id),
      resumos: db.summariesOf(r.id),
    })
  })

  w.post('/meetings/:id/proposal', async (c) => {
    const r = myMeeting(c)
    if (!r.resumo) throw new RequestError(409, 'This meeting does not have AI notes yet.')
    const b = await body(c, z.object({ pedido: z.string().trim().min(1).max(500) }))
    const material = [
      '## Current notes',
      r.resumo,
      '',
      '## Transcript',
      meetingTranscript(r).slice(0, 60_000),
      '',
      '## The request',
      b.pedido,
    ].join('\n')
    try {
      const text = await requestOnMain(
        c.get('workspace'),
        systemChangeNotes(personLanguage(c.get('pessoa'))),
        material,
      )
      if (!text?.trim())
        throw new RequestError(409, 'To change the notes, connect an AI provider in Settings › AI and usage.')
      return c.json({ texto: text.trim() })
    } catch (e) {
      if (e instanceof RequestError) throw e
      log.warn('notes proposal failed', { erro: String(e) })
      throw new RequestError(502, 'The AI did not respond just now. Try again.')
    }
  })

  w.post('/meetings/:id/correct', async (c) => {
    const r = myMeeting(c)
    const b = await body(
      c,
      z.object({ de: z.string().trim().min(1).max(80), para: z.string().trim().min(1).max(80) }),
    )
    let swap = 0
    for (const t of db.snippetsOf(r.id)) {
      const created = fixName(t.texto, b.de, b.para)
      if (created !== t.texto) {
        db.changeSnippetText(t.id, created)
        swap++
      }
    }
    const fresh = db.changeMeeting(r.id, {
      notas: fixName(r.notas, b.de, b.para),
      ...(r.resumo ? { resumo: fixName(r.resumo, b.de, b.para) } : {}),
    }) as Meeting
    db.putInDictionary(r.workspaceId, b.para)
    avisa(r.workspaceId, { tipo: 'reuniao', reuniao: fresh })
    return c.json({ reuniao: fresh, trechos: db.snippetsOf(r.id), trocas: swap })
  })

  w.patch('/meetings/:id', async (c) => {
    const r = myMeeting(c)
    const b = await body(
      c,
      z.object({
        titulo: z.string().trim().min(1).max(200).optional(),
        notas: z.string().max(100_000).optional(),
        resumo: z.string().max(100_000).optional(),
      }),
    )
    const fresh = db.changeMeeting(r.id, b) as Meeting
    if (b.resumo !== undefined) db.swapMeetingActions(r, extractActions(b.resumo))
    avisa(r.workspaceId, { tipo: 'reuniao', reuniao: fresh })
    return c.json(fresh)
  })

  w.delete('/meetings/:id', (c) => {
    const r = myMeeting(c)
    db.deleteMeeting(r.id)
    deleteAudios(cfg.DATA_DIR, r.id)
    avisa(r.workspaceId, { tipo: 'reuniao', reuniao: r, removida: true })
    return c.body(null, 204)
  })

  const registerText = (r: Meeting, a: MeetingAudio, raw: string) => {
    let text = clearTranscript(raw)
    if (!text) {
      db.changeMeetingAudio(a.id, { estado: 'empty' })
      return null
    }
    const hourRange = { inicioMs: a.inicioMs, fimMs: a.fimMs }
    const other = db.snippetsOf(r.id).filter((t) => t.quem !== a.quem && cruzam(hourRange, t))
    if (a.quem === 'eu' && other.length) {
      const withoutEcho = stripEcho(text, other.map((t) => t.texto).join(' '))
      if (!withoutEcho) {
        db.changeMeetingAudio(a.id, { estado: 'done' })
        return null
      }
      text = withoutEcho
    }
    const snippet = db.createSnippet({
      reuniaoId: r.id,
      quem: a.quem,
      inicioMs: a.inicioMs,
      fimMs: a.fimMs,
      texto: text,
    })
    if (a.quem === 'outros') {
      const system = [snippet, ...other.filter((t) => t.quem === 'outros')]
      for (const t of other) {
        if (t.quem !== 'eu') continue
        const withoutEcho = stripEcho(
          t.texto,
          system
            .filter((x) => cruzam(x, t))
            .map((x) => x.texto)
            .join(' '),
        )
        if (withoutEcho === t.texto) continue
        db.deleteSnippet(t.id)
        avisa(r.workspaceId, {
          tipo: 'reuniao-trecho',
          reuniaoId: r.id,
          pessoaId: r.pessoaId,
          trecho: t,
          removido: true,
        })
        if (withoutEcho) {
          const clean = db.createSnippet({ ...t, texto: withoutEcho })
          avisa(r.workspaceId, {
            tipo: 'reuniao-trecho',
            reuniaoId: r.id,
            pessoaId: r.pessoaId,
            trecho: clean,
          })
        }
      }
    }
    db.changeMeetingAudio(a.id, { estado: 'done' })
    avisa(r.workspaceId, { tipo: 'reuniao-trecho', reuniaoId: r.id, pessoaId: r.pessoaId, trecho: snippet })
    return snippet
  }

  const readyEngine = (ws: Workspace): string | null => {
    const m = voz.motorDoWs(ws)
    if (!m)
      return 'Nothing transcribes voice in this space. Pick an engine in Settings › AI and usage › Voice.'
    if (m.tipo === 'local' && !voz.local.ready(m.modelo))
      return 'The voice model is still downloading. Try again shortly.'
    return null
  }

  const inTranscript = new Set<string>()
  const transcribeAudio = async (r: Meeting, a: MeetingAudio) => {
    const ws = db.workspace(r.workspaceId)
    if (!ws || inTranscript.has(a.id)) return 'pendente' as const
    const bytes = readAudio(cfg.DATA_DIR, r.id, a.id)
    if (!bytes) {
      db.changeMeetingAudio(a.id, { estado: 'failed', erro: 'o arquivo sumiu' })
      return null
    }
    inTranscript.add(a.id)
    try {
      const context = sideContext(db.snippetsOf(r.id), a.quem, a.inicioMs)
      const text = ((await voz.transcreve(ws, bytes, a.tipo, context)) ?? '').trim()
      return registerText(r, a, text)
    } catch (e) {
      const attempts = a.tentativas + 1
      log.warn('meeting segment failed', { erro: String(e), tentativas: attempts })
      db.changeMeetingAudio(a.id, {
        tentativas: attempts,
        erro: String(e).slice(0, 300),
        ...(attempts >= SNIPPET_ATTEMPTS ? { estado: 'failed' as const } : {}),
      })
      return 'pendente' as const
    } finally {
      inTranscript.delete(a.id)
    }
  }

  const tryPending = async (onlyOf?: Id) => {
    const pending = onlyOf
      ? db.meetingAudios(onlyOf).filter((a) => a.estado === 'pending')
      : db.pendingAudios()
    for (const a of pending) {
      const r = db.meeting(a.reuniaoId)
      const ws = r && db.workspace(r.workspaceId)
      if (!r || !ws || readyEngine(ws)) continue
      await transcribeAudio(r, a)
    }
  }
  relogios.aCada(
    () => void tryPending().catch((e) => log.warn('trechos pendentes falharam', { erro: String(e) })),
    60_000,
  )

  for (const r of db.meetingsIn('summarizing')) void summarizeMeeting(r.workspaceId, r.id)

  const forgetOldAudios = () => {
    for (const id of db.meetingsWithOldAudio(Date.now() - MEETING_AUDIO_DAYS * 86_400_000)) {
      deleteAudios(cfg.DATA_DIR, id)
      db.forgetMeetingAudios(id)
    }
  }
  relogios.aCada(() => {
    try {
      forgetOldAudios()
    } catch (e) {
      log.warn('meeting audio cleanup failed', { erro: String(e) })
    }
  }, 6 * 3_600_000)

  w.post('/meetings/:id/excerpts', async (c) => {
    const r = myMeeting(c)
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
    const type = (c.req.header('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
    if (!type.startsWith('audio/')) throw new RequestError(415, 'Send the audio as audio/wav.')
    const withoutEngine = readyEngine(ws)
    if (withoutEngine) throw new RequestError(409, withoutEngine)
    const audio = new Uint8Array(await c.req.arrayBuffer())
    if (!audio.length) throw new RequestError(400, 'The audio was empty.')
    const a = db.createMeetingAudio({
      reuniaoId: r.id,
      quem: q.data.quem,
      inicioMs: q.data.inicio,
      fimMs: q.data.fim,
      tipo: type,
    })
    saveAudio(cfg.DATA_DIR, r.id, a.id, audio)
    const snippet = await transcribeAudio(r, a)
    if (snippet === 'pendente') return c.json({ trecho: null, pendente: true }, 202)
    return c.json({ trecho: snippet }, snippet ? 201 : 200)
  })

  const retranscrevendo = new Set<string>()
  const retranscreve = async (r: Meeting) => {
    const ws = db.workspace(r.workspaceId)
    if (!ws) return
    const trOwner = (text: string) => translateInLanguage(personLanguage(db.person(r.pessoaId)), text)
    const end = (snippets: MeetingSnippet[] | null, reason?: string) =>
      avisa(r.workspaceId, {
        tipo: 'reuniao-transcricao',
        reuniaoId: r.id,
        pessoaId: r.pessoaId,
        trechos: snippets,
        ...(reason ? { motivo: reason } : {}),
      })
    try {
      const audios = db.meetingAudios(r.id).filter((a) => a.estado !== 'pending')
      const fresh: Omit<MeetingSnippet, 'id'>[] = []
      for (const a of audios) {
        const bytes = readAudio(cfg.DATA_DIR, r.id, a.id)
        if (!bytes) continue
        const context = sideContext(fresh, a.quem, a.inicioMs)
        const text = clearTranscript(((await voz.transcreve(ws, bytes, a.tipo, context)) ?? '').trim())
        if (text)
          fresh.push({ reuniaoId: r.id, quem: a.quem, inicioMs: a.inicioMs, fimMs: a.fimMs, texto: text })
      }
      const clean = fresh.flatMap((t) => {
        if (t.quem !== 'eu') return [t]
        const system = fresh.filter((x) => x.quem === 'outros' && cruzam(x, t))
        if (!system.length) return [t]
        const withoutEcho = stripEcho(t.texto, system.map((x) => x.texto).join(' '))
        return withoutEcho ? [{ ...t, texto: withoutEcho }] : []
      })
      const old = db.snippetsOf(r.id)
      if (!worthRotating(old, clean))
        return end(
          null,
          trOwner('The new transcript came out much smaller than the old one: the old one was kept.'),
        )
      for (const t of old) db.deleteSnippet(t.id)
      const created = clean.map((t) => db.createSnippet(t))
      end(created)
    } catch (e) {
      log.warn('redoing the transcript failed', { erro: String(e) })
      end(null, trOwner('The voice engine did not respond. The old transcript was kept.'))
    } finally {
      retranscrevendo.delete(r.id)
    }
  }
  w.post('/meetings/:id/retranscribe', (c) => {
    const r = myMeeting(c)
    if (r.estado === 'recording')
      throw new RequestError(409, 'End the meeting before redoing the transcript.')
    const withoutEngine = readyEngine(c.get('workspace'))
    if (withoutEngine) throw new RequestError(409, withoutEngine)
    if (!db.meetingAudios(r.id).length)
      throw new RequestError(409, "This meeting's audio is no longer stored.")
    if (!retranscrevendo.has(r.id)) {
      retranscrevendo.add(r.id)
      void retranscreve(r)
    }
    return c.json({ ok: true }, 202)
  })

  w.post('/meetings/:id/finish', (c) => {
    const r = myMeeting(c)
    if (r.estado !== 'recording') return c.json(r)
    const fresh = db.changeMeeting(r.id, { estado: 'summarizing', fim: Date.now(), erro: null }) as Meeting
    avisa(r.workspaceId, { tipo: 'reuniao', reuniao: fresh })
    void summarizeMeeting(r.workspaceId, r.id)
    return c.json(fresh)
  })

  const questionSchema = z.object({
    pergunta: z.string().trim().min(1).max(2000),
    historico: z
      .array(z.object({ pergunta: z.string().max(2000), resposta: z.string().max(20_000) }))
      .max(10)
      .default([]),
  })
  const reply = async (c: Context<{ Variables: Vars }>, material: string) => {
    const b = await body(c, questionSchema)
    try {
      const response = await requestOnMain(
        c.get('workspace'),
        questionSystem(personLanguage(c.get('pessoa'))),
        questionRequest(material, b.historico, b.pergunta),
      )
      return c.json({
        pergunta: b.pergunta,
        resposta:
          response ?? tr(c, 'To ask about meetings, connect an AI provider in Settings › AI and usage.'),
      })
    } catch (e) {
      log.warn('meeting question failed', { erro: String(e) })
      throw new RequestError(502, 'The AI did not respond just now. Try again.')
    }
  }
  w.post('/meetings/:id/ask', (c) => {
    const r = myMeeting(c)
    return reply(c, meetingMaterial(r, db.snippetsOf(r.id), c.get('pessoa').nome))
  })
  w.post('/meetings/ask', (c) =>
    reply(
      c,
      severalMaterial(
        db.meetingsOf(c.get('workspace').id, c.get('pessoa').id, 30).filter((r) => r.estado !== 'recording'),
      ),
    ),
  )

  w.post('/meetings/:id/summarize', async (c) => {
    const r = myMeeting(c)
    if (r.estado === 'recording') throw new RequestError(409, 'End the meeting before the summary.')
    if (summarizingMeeting.has(r.id)) return c.json(r)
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
    const fresh = db.changeMeeting(r.id, {
      estado: 'summarizing',
      erro: null,
      ...(b.modelo ? { modelo: b.modelo } : {}),
    }) as Meeting
    avisa(r.workspaceId, { tipo: 'reuniao', reuniao: fresh })
    void summarizeMeeting(r.workspaceId, r.id)
    return c.json(fresh)
  })

  return { avisaReunioesComecando: notifyStartingMeetings }
}
