import type { EventSchedule } from '@broto/types'
import { Failure } from './failure'
import { pkce, random } from './sso'

const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events.readonly']
const AUTORIZA = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN = 'https://oauth2.googleapis.com/token'
const REVOKE = 'https://oauth2.googleapis.com/revoke'
const EVENTS = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'

export interface GoogleCall {
  refresh: string
  email: string
}

export class CalendarDisabled extends Failure {}

interface PendingEntry {
  workspaceId: string
  pessoaId: string
  verificador: string
  ate: number
}

interface GoogleEvent {
  id?: string
  status?: string
  summary?: string
  start?: { dateTime?: string; date?: string }
  end?: { dateTime?: string; date?: string }
  hangoutLink?: string
  recurringEventId?: string
  location?: string
  description?: string
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] }
  attendees?: {
    email?: string
    displayName?: string
    self?: boolean
    responseStatus?: string
    resource?: boolean
  }[]
}

const CALL_LINK =
  /https:\/\/(?:[\w-]+\.)?(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com|teams\.live\.com|whereby\.com|webex\.com|meet\.jit\.si)\/[^\s<>"')]+/i

export function toEvent(e: GoogleEvent): EventSchedule | null {
  if (!e.id || e.status === 'cancelled') return null
  const wholeDay = !e.start?.dateTime
  const start = Date.parse(e.start?.dateTime ?? e.start?.date ?? '')
  const end = Date.parse(e.end?.dateTime ?? e.end?.date ?? '')
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null
  const video = e.conferenceData?.entryPoints?.find((p) => p.entryPointType === 'video')?.uri
  const link =
    e.hangoutLink ?? video ?? `${e.location ?? ''} ${e.description ?? ''}`.match(CALL_LINK)?.[0] ?? null
  const eu = e.attendees?.find((a) => a.self)
  return {
    id: e.id,
    titulo: e.summary?.trim() || 'Untitled',
    inicio: start,
    fim: end,
    diaInteiro: wholeDay,
    link,
    participantes: (e.attendees ?? [])
      .filter((a) => a.email && !a.resource)
      .map((a) => ({ nome: a.displayName ?? null, email: a.email as string })),
    recusado: eu?.responseStatus === 'declined',
    reuniaoId: null,
    serie: e.recurringEventId ?? null,
  }
}

export const isMeeting = (e: EventSchedule) =>
  !e.diaInteiro && !e.recusado && (Boolean(e.link) || e.participantes.length > 1)

export class GoogleCalendar {
  private readonly pendentes = new Map<string, PendingEntry>()
  private readonly acessos = new Map<string, { token: string; ate: number }>()
  private readonly cache = new Map<string, { eventos: EventSchedule[]; ate: number }>()

  constructor(
    private readonly o: {
      clienteId?: string | undefined
      segredo?: string | undefined
      publicUrl: string
      busca?: typeof fetch
    },
  ) {}

  get disponivel() {
    return Boolean(this.o.clienteId && this.o.segredo)
  }

  get volta() {
    return `${this.o.publicUrl.replace(/\/$/, '')}/api/calendar/google/callback`
  }

  private get busca() {
    return this.o.busca ?? fetch
  }

  async start(workspaceId: string, personId: string) {
    const { verificador, desafio } = await pkce()
    const state = random(24)
    this.pendentes.set(state, { workspaceId, pessoaId: personId, verificador, ate: Date.now() + 10 * 60_000 })
    for (const [k, v] of this.pendentes) if (v.ate < Date.now()) this.pendentes.delete(k)
    const u = new URL(AUTORIZA)
    u.search = new URLSearchParams({
      response_type: 'code',
      client_id: this.o.clienteId ?? '',
      redirect_uri: this.volta,
      scope: SCOPES.join(' '),
      state,
      code_challenge: desafio,
      code_challenge_method: 'S256',
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
    }).toString()
    return { url: u.toString(), state }
  }

  returnTo(state: string): string | null {
    return this.pendentes.get(state)?.workspaceId ?? null
  }

  async finish(
    state: string,
    code: string,
  ): Promise<{ workspaceId: string; pessoaId: string; ligacao: GoogleCall }> {
    const p = this.pendentes.get(state)
    this.pendentes.delete(state)
    if (!p || p.ate < Date.now()) throw new Failure('The connection expired. Try again.')
    const r = await this.busca(TOKEN, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: this.volta,
        client_id: this.o.clienteId ?? '',
        client_secret: this.o.segredo ?? '',
        code_verifier: p.verificador,
      }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!r.ok) throw new Failure('Google answered {status} when exchanging the code.', { status: r.status })
    const d = (await r.json()) as {
      refresh_token?: string
      access_token?: string
      expires_in?: number
      id_token?: string
      scope?: string
    }
    if (!d.refresh_token) throw new Failure('Google did not send the refresh key. Try again.')
    if (!d.scope?.includes('calendar.events.readonly'))
      throw new Failure('No permission to read the calendar. Connect again and check the calendar box.')
    const email = String(
      (
        JSON.parse(Buffer.from(d.id_token?.split('.')[1] ?? '', 'base64url').toString() || '{}') as {
          email?: string
        }
      ).email ?? '',
    )
    const call = { refresh: d.refresh_token, email }
    if (d.access_token)
      this.acessos.set(call.refresh, {
        token: d.access_token,
        ate: Date.now() + ((d.expires_in ?? 3600) - 60) * 1000,
      })
    return { workspaceId: p.workspaceId, pessoaId: p.pessoaId, ligacao: call }
  }

  private async access(l: GoogleCall): Promise<string> {
    const a = this.acessos.get(l.refresh)
    if (a && a.ate > Date.now()) return a.token
    const r = await this.busca(TOKEN, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: l.refresh,
        client_id: this.o.clienteId ?? '',
        client_secret: this.o.segredo ?? '',
      }),
      signal: AbortSignal.timeout(10_000),
    })
    if (r.status === 400 || r.status === 401)
      throw new CalendarDisabled('Google no longer accepts the connection. Connect again.')
    if (!r.ok) throw new Failure('Google answered {status}.', { status: r.status })
    const d = (await r.json()) as { access_token?: string; expires_in?: number }
    if (!d.access_token) throw new Failure('Google did not send the access.')
    this.acessos.set(l.refresh, {
      token: d.access_token,
      ate: Date.now() + ((d.expires_in ?? 3600) - 60) * 1000,
    })
    return d.access_token
  }

  async events(l: GoogleCall, now = Date.now()): Promise<EventSchedule[]> {
    const c = this.cache.get(l.refresh)
    if (c && c.ate > now) return c.eventos
    const from = new Date(now)
    from.setHours(0, 0, 0, 0)
    const u = new URL(EVENTS)
    u.search = new URLSearchParams({
      timeMin: from.toISOString(),
      timeMax: new Date(now + 24 * 3_600_000).toISOString(),
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '100',
    }).toString()
    const r = await this.busca(u.toString(), {
      headers: { authorization: `Bearer ${await this.access(l)}`, accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    })
    if (r.status === 401 || r.status === 403) {
      this.acessos.delete(l.refresh)
      throw new CalendarDisabled('The calendar refused access. Connect again.')
    }
    if (!r.ok) throw new Failure('The calendar answered {status}.', { status: r.status })
    const items = ((await r.json()) as { items?: GoogleEvent[] }).items ?? []
    const events = items.map(toEvent).filter((e): e is EventSchedule => e !== null)
    this.cache.set(l.refresh, { eventos: events, ate: now + 120_000 })
    return events
  }

  async disable(l: GoogleCall) {
    this.acessos.delete(l.refresh)
    this.cache.delete(l.refresh)
    await this.busca(`${REVOKE}?token=${encodeURIComponent(l.refresh)}`, {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
    }).catch(() => {})
  }
}
