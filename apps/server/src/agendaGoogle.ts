import type { EventSchedule } from '@broto/tipos'
import { Falha } from './falha'
import { aleatorio, pkce } from './sso'

const ESCOPOS = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events.readonly']
const AUTORIZA = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN = 'https://oauth2.googleapis.com/token'
const REVOGA = 'https://oauth2.googleapis.com/revoke'
const EVENTOS = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'

export interface LigacaoGoogle {
  refresh: string
  email: string
}

export class AgendaDesligada extends Falha {}

interface Pendente {
  workspaceId: string
  pessoaId: string
  verificador: string
  ate: number
}

interface EventoGoogle {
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

const LINK_DE_CHAMADA =
  /https:\/\/(?:[\w-]+\.)?(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com|teams\.live\.com|whereby\.com|webex\.com|meet\.jit\.si)\/[^\s<>"')]+/i

export function paraEvento(e: EventoGoogle): EventSchedule | null {
  if (!e.id || e.status === 'cancelled') return null
  const diaInteiro = !e.start?.dateTime
  const inicio = Date.parse(e.start?.dateTime ?? e.start?.date ?? '')
  const fim = Date.parse(e.end?.dateTime ?? e.end?.date ?? '')
  if (!Number.isFinite(inicio) || !Number.isFinite(fim)) return null
  const video = e.conferenceData?.entryPoints?.find((p) => p.entryPointType === 'video')?.uri
  const link =
    e.hangoutLink ?? video ?? `${e.location ?? ''} ${e.description ?? ''}`.match(LINK_DE_CHAMADA)?.[0] ?? null
  const eu = e.attendees?.find((a) => a.self)
  return {
    id: e.id,
    titulo: e.summary?.trim() || 'Untitled',
    inicio,
    fim,
    diaInteiro,
    link,
    participantes: (e.attendees ?? [])
      .filter((a) => a.email && !a.resource)
      .map((a) => ({ nome: a.displayName ?? null, email: a.email as string })),
    recusado: eu?.responseStatus === 'declined',
    reuniaoId: null,
    serie: e.recurringEventId ?? null,
  }
}

export const ehReuniao = (e: EventSchedule) =>
  !e.diaInteiro && !e.recusado && (Boolean(e.link) || e.participantes.length > 1)

export class AgendaGoogle {
  private readonly pendentes = new Map<string, Pendente>()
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
    return `${this.o.publicUrl.replace(/\/$/, '')}/api/agenda/google/volta`
  }

  private get busca() {
    return this.o.busca ?? fetch
  }

  async comeca(workspaceId: string, pessoaId: string) {
    const { verificador, desafio } = await pkce()
    const state = aleatorio(24)
    this.pendentes.set(state, { workspaceId, pessoaId, verificador, ate: Date.now() + 10 * 60_000 })
    for (const [k, v] of this.pendentes) if (v.ate < Date.now()) this.pendentes.delete(k)
    const u = new URL(AUTORIZA)
    u.search = new URLSearchParams({
      response_type: 'code',
      client_id: this.o.clienteId ?? '',
      redirect_uri: this.volta,
      scope: ESCOPOS.join(' '),
      state,
      code_challenge: desafio,
      code_challenge_method: 'S256',
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
    }).toString()
    return { url: u.toString(), state }
  }

  ondeVolta(state: string): string | null {
    return this.pendentes.get(state)?.workspaceId ?? null
  }

  async termina(
    state: string,
    code: string,
  ): Promise<{ workspaceId: string; pessoaId: string; ligacao: LigacaoGoogle }> {
    const p = this.pendentes.get(state)
    this.pendentes.delete(state)
    if (!p || p.ate < Date.now()) throw new Falha('The connection expired. Try again.')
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
    if (!r.ok) throw new Falha('Google answered {status} when exchanging the code.', { status: r.status })
    const d = (await r.json()) as {
      refresh_token?: string
      access_token?: string
      expires_in?: number
      id_token?: string
      scope?: string
    }
    if (!d.refresh_token) throw new Falha('Google did not send the refresh key. Try again.')
    if (!d.scope?.includes('calendar.events.readonly'))
      throw new Falha('No permission to read the calendar. Connect again and check the calendar box.')
    const email = String(
      (
        JSON.parse(Buffer.from(d.id_token?.split('.')[1] ?? '', 'base64url').toString() || '{}') as {
          email?: string
        }
      ).email ?? '',
    )
    const ligacao = { refresh: d.refresh_token, email }
    if (d.access_token)
      this.acessos.set(ligacao.refresh, {
        token: d.access_token,
        ate: Date.now() + ((d.expires_in ?? 3600) - 60) * 1000,
      })
    return { workspaceId: p.workspaceId, pessoaId: p.pessoaId, ligacao }
  }

  private async acesso(l: LigacaoGoogle): Promise<string> {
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
      throw new AgendaDesligada('Google no longer accepts the connection. Connect again.')
    if (!r.ok) throw new Falha('Google answered {status}.', { status: r.status })
    const d = (await r.json()) as { access_token?: string; expires_in?: number }
    if (!d.access_token) throw new Falha('Google did not send the access.')
    this.acessos.set(l.refresh, {
      token: d.access_token,
      ate: Date.now() + ((d.expires_in ?? 3600) - 60) * 1000,
    })
    return d.access_token
  }

  async eventos(l: LigacaoGoogle, agora = Date.now()): Promise<EventSchedule[]> {
    const c = this.cache.get(l.refresh)
    if (c && c.ate > agora) return c.eventos
    const de = new Date(agora)
    de.setHours(0, 0, 0, 0)
    const u = new URL(EVENTOS)
    u.search = new URLSearchParams({
      timeMin: de.toISOString(),
      timeMax: new Date(agora + 24 * 3_600_000).toISOString(),
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '100',
    }).toString()
    const r = await this.busca(u.toString(), {
      headers: { authorization: `Bearer ${await this.acesso(l)}`, accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    })
    if (r.status === 401 || r.status === 403) {
      this.acessos.delete(l.refresh)
      throw new AgendaDesligada('The calendar refused access. Connect again.')
    }
    if (!r.ok) throw new Falha('The calendar answered {status}.', { status: r.status })
    const itens = ((await r.json()) as { items?: EventoGoogle[] }).items ?? []
    const eventos = itens.map(paraEvento).filter((e): e is EventSchedule => e !== null)
    this.cache.set(l.refresh, { eventos, ate: agora + 120_000 })
    return eventos
  }

  async desliga(l: LigacaoGoogle) {
    this.acessos.delete(l.refresh)
    this.cache.delete(l.refresh)
    await this.busca(`${REVOGA}?token=${encodeURIComponent(l.refresh)}`, {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
    }).catch(() => {})
  }
}
