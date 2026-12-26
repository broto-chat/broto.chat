/** A agenda do Google nas Reuniões. Sem rede: o Google é falso. */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import type { Meeting, Notice, SituationSchedule } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { GoogleCalendar, isMeeting, toEvent } from './googleCalendar'

setDefaultTimeout(30_000)

describe('Google event into broto event', () => {
  test('finds the call link, who was invited and who declined', () => {
    const meet = toEvent({
      id: 'e1',
      summary: ' Daily ',
      start: { dateTime: '2026-12-17T12:00:00Z' },
      end: { dateTime: '2026-12-17T12:15:00Z' },
      hangoutLink: 'https://meet.google.com/abc-defg-hij',
      attendees: [
        { email: 'ana@x.com', self: true, responseStatus: 'accepted' },
        { email: 'beto@x.com', displayName: 'Beto' },
        { email: 'sala@resource.calendar.google.com', resource: true },
      ],
    })
    expect(meet).toMatchObject({
      titulo: 'Daily',
      inicio: Date.parse('2026-12-17T12:00:00Z'),
      link: 'https://meet.google.com/abc-defg-hij',
      participantes: [
        { nome: null, email: 'ana@x.com' },
        { nome: 'Beto', email: 'beto@x.com' },
      ],
      recusado: false,
      diaInteiro: false,
    })
    expect(meet && isMeeting(meet)).toBe(true)
    // Zoom no local
    const zoom = toEvent({
      id: 'e2',
      start: { dateTime: '2026-12-17T13:00:00Z' },
      end: { dateTime: '2026-12-17T14:00:00Z' },
      location: 'Sala 2 / https://acme.zoom.us/j/123456?pwd=x',
    })
    expect(zoom?.link).toBe('https://acme.zoom.us/j/123456?pwd=x')
    expect(zoom?.titulo).toBe('Untitled')
    // recusado, dia inteiro e sozinho sem link: sem aviso
    const rejected = toEvent({
      id: 'e3',
      start: { dateTime: '2026-12-17T15:00:00Z' },
      end: { dateTime: '2026-12-17T16:00:00Z' },
      hangoutLink: 'https://meet.google.com/x',
      attendees: [{ email: 'ana@x.com', self: true, responseStatus: 'declined' }],
    })
    expect(rejected && isMeeting(rejected)).toBe(false)
    const feriado = toEvent({ id: 'e4', start: { date: '2026-12-25' }, end: { date: '2026-12-26' } })
    expect(feriado?.diaInteiro).toBe(true)
    expect(feriado && isMeeting(feriado)).toBe(false)
    const focus = toEvent({
      id: 'e5',
      start: { dateTime: '2026-12-17T17:00:00Z' },
      end: { dateTime: '2026-12-17T18:00:00Z' },
    })
    expect(focus && isMeeting(focus)).toBe(false)
    expect(toEvent({ id: 'e6', status: 'cancelled', start: { dateTime: 'x' } })).toBeNull()
  })
})

describe('the connection state', () => {
  const fakeToken = (async () =>
    Response.json({
      access_token: 'a',
      refresh_token: 'r',
      scope: 'calendar.events.readonly',
      id_token: `x.${Buffer.from('{"email":"ana@x.com"}').toString('base64url')}.y`,
    })) as unknown as typeof fetch
  const schedule = () =>
    new GoogleCalendar({ clienteId: 'c', segredo: 's', publicUrl: 'http://x', busca: fakeToken })

  test('valid only once: the second return with the same state is refused', async () => {
    const a = schedule()
    const { state } = await a.start('w1', 'p1')
    expect((await a.finish(state, 'codigo')).ligacao).toEqual({ refresh: 'r', email: 'ana@x.com' })
    await expect(a.finish(state, 'codigo')).rejects.toThrow('expired')
  })

  test('asking which workspace it is does not spend the state', async () => {
    const a = schedule()
    const { state } = await a.start('w1', 'p1')
    expect(a.returnTo(state)).toBe('w1')
    expect(a.returnTo(state)).toBe('w1')
    expect((await a.finish(state, 'codigo')).workspaceId).toBe('w1')
    expect(a.returnTo(state)).toBeNull()
  })

  test('unknown state connects nothing', async () => {
    await expect(schedule().finish('inventado', 'codigo')).rejects.toThrow('expired')
  })

  test('without permission to read the calendar, it does not connect', async () => {
    const withoutCalendar = (async () =>
      Response.json({ refresh_token: 'r', scope: 'openid email' })) as unknown as typeof fetch
    const a = new GoogleCalendar({
      clienteId: 'c',
      segredo: 's',
      publicUrl: 'http://x',
      busca: withoutCalendar,
    })
    const { state } = await a.start('w1', 'p1')
    await expect(a.finish(state, 'codigo')).rejects.toThrow('No permission')
  })
})

const dir = temporaryFolder('broto-agenda-')
const database = new Db(join(dir, 'b.db'))
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''
/** o que o Google falso viu: os pedidos de token e de eventos */
const requests: { url: string; corpo: string }[] = []
let dailyStart = Date.now() + 30_000
let googleReject = false

const idToken = (email: string) => `x.${Buffer.from(JSON.stringify({ email })).toString('base64url')}.y`
const google = (async (u: string, init?: RequestInit) => {
  const url = String(u)
  requests.push({ url, corpo: String(init?.body ?? '') })
  if (url.startsWith('https://oauth2.googleapis.com/token')) {
    if (googleReject) return new Response('{"error":"invalid_grant"}', { status: 400 })
    return Response.json({
      access_token: 'acesso-1',
      expires_in: 3600,
      refresh_token: 'renova-1',
      scope: 'openid email https://www.googleapis.com/auth/calendar.events.readonly',
      id_token: idToken('ana@empresa.com'),
    })
  }
  if (url.startsWith('https://www.googleapis.com/calendar/v3/')) {
    expect(((init?.headers ?? {}) as Record<string, string>).authorization).toBe('Bearer acesso-1')
    return Response.json({
      items: [
        {
          id: 'daily',
          summary: 'Daily do produto',
          start: { dateTime: new Date(dailyStart).toISOString() },
          end: { dateTime: new Date(dailyStart + 15 * 60_000).toISOString() },
          hangoutLink: 'https://meet.google.com/abc-defg-hij',
          attendees: [
            { email: 'ana@empresa.com', self: true },
            { email: 'beto@empresa.com', displayName: 'Beto' },
          ],
        },
        {
          id: 'almoco',
          summary: 'Lunch',
          start: { dateTime: new Date(dailyStart).toISOString() },
          end: { dateTime: new Date(dailyStart + 3_600_000).toISOString() },
        },
      ],
    })
  }
  if (url.startsWith('https://oauth2.googleapis.com/revoke')) return new Response('')
  return new Response('?', { status: 404 })
}) as unknown as typeof fetch

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
  const googleCalendar = new GoogleCalendar({
    clienteId: 'cliente.apps.googleusercontent.com',
    segredo: 'segredo-do-app',
    publicUrl: 'http://localhost',
    busca: google,
  })
  app = createApp({
    config: cfg,
    db: database,
    cifra: await createCipher('s'.repeat(32)),
    agendaGoogle: googleCalendar,
  })
  const r = await app.app.request('http://localhost/api/account/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: 'Ana', email: 'ana@agenda.test', senha: 'senha-bem-longa-1' }),
  })
  cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

const request = (method: string, path: string, body?: unknown, extra: Record<string, string> = {}) =>
  app.app.request(`http://localhost/api${path}`, {
    method: method,
    headers: { cookie, 'content-type': 'application/json', ...extra },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
const situation = async () => (await (await request('GET', `/w/${ws}/calendar`)).json()) as SituationSchedule

/** Liga a agenda como o navegador faria: pede o endereço, vai ao Google e volta com o código. */
const enable = async (stateWithCookie = true) => {
  const r = await request('POST', `/w/${ws}/calendar/google/connect`)
  const { url } = (await r.json()) as { url: string }
  const u = new URL(url)
  const stuck = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  const state = u.searchParams.get('state') ?? ''
  const rollback = await app.app.request(
    `http://localhost/api/calendar/google/callback?state=${state}&code=codigo-1`,
    {
      headers: { cookie: stateWithCookie ? `${cookie}; ${stuck}` : cookie },
    },
  )
  return { u, volta: rollback }
}

describe('connect the calendar and follow the meetings', () => {
  test('connects through Google with PKCE, read only, and stores the key encrypted', async () => {
    expect(await situation()).toMatchObject({ disponivel: true, conectada: false, eventos: [] })
    const { u, volta } = await enable()
    expect(u.origin + u.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(u.searchParams.get('scope')).toContain('calendar.events.readonly')
    expect(u.searchParams.get('code_challenge_method')).toBe('S256')
    expect(u.searchParams.get('access_type')).toBe('offline')
    expect(u.searchParams.get('redirect_uri')).toBe('http://localhost/api/calendar/google/callback')
    expect(volta.status).toBe(302)
    expect(volta.headers.get('location')).toBe(`/w/${ws}/meetings?agenda=ligada`)
    // a troca do código levou o verificador do PKCE
    expect(requests.find((p) => p.url.includes('/token'))?.corpo).toContain('code_verifier=')
    // a chave de renovar não fica em texto puro no banco
    const person = database.members(ws)[0]?.id as string
    expect(database.secret(ws, `agenda-google:${person}`)).not.toContain('renova-1')

    const s = await situation()
    expect(s).toMatchObject({ conectada: true, email: 'ana@empresa.com', erro: null })
    expect(s.eventos.map((e) => e.titulo)).toEqual(['Daily do produto', 'Lunch'])
  })

  test('the return with the state from another browser connects nothing', async () => {
    const { volta } = await enable(false)
    expect(volta.headers.get('location')).toBe('/')
  })

  test('a refusal returns a fixed code and keeps the text out of the address', async () => {
    const r = await request('POST', `/w/${ws}/calendar/google/connect`)
    const state = new URL(((await r.json()) as { url: string }).url).searchParams.get('state') ?? ''
    const stuck = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    const back = await app.app.request(
      `http://localhost/api/calendar/google/callback?state=${state}&error=access_denied`,
      { headers: { cookie: `${cookie}; ${stuck}` } },
    )
    expect(back.headers.get('location')).toBe(`/w/${ws}/meetings?agenda=erro`)
    expect(back.headers.get('set-cookie')).toContain(
      `broto_link_error=${encodeURIComponent('Você não autorizou a agenda.')}`,
    )
  })

  test('at meeting time it warns only once, and does not warn about what is not a meeting', async () => {
    const notices: Notice[] = []
    const target = app.central.listen(ws, (a) => {
      notices.push(a)
    })
    await app.avisaReunioesComecando()
    await app.avisaReunioesComecando()
    target()
    const starting = notices.filter((a) => a.tipo === 'reuniao-comecando')
    expect(starting).toHaveLength(1)
    expect(starting[0]?.tipo === 'reuniao-comecando' && starting[0].evento.titulo).toBe('Daily do produto')
  })

  test('recording from the event carries the title, the link and the participants', async () => {
    const r = (await (
      await request('POST', `/w/${ws}/meetings`, { titulo: 'Meeting on 12/17, 09:00', eventoId: 'daily' })
    ).json()) as Meeting
    expect(r.titulo).toBe('Daily do produto')
    expect(r.evento).toEqual({
      id: 'daily',
      provedor: 'google',
      link: 'https://meet.google.com/abc-defg-hij',
      participantes: [
        { nome: null, email: 'ana@empresa.com' },
        { nome: 'Beto', email: 'beto@empresa.com' },
      ],
      serie: null,
    })
    // a agenda mostra que este evento já tem reunião
    expect((await situation()).eventos.find((e) => e.id === 'daily')?.reuniaoId).toBe(r.id)
  })

  test('key revoked at Google becomes a notice to reconnect; disconnecting deletes the key', async () => {
    const other = new GoogleCalendar({ clienteId: 'c', segredo: 's', publicUrl: 'http://x', busca: google })
    googleReject = true
    await expect(other.events({ refresh: 'velha', email: '' })).rejects.toThrow('Connect again')
    googleReject = false
    expect((await request('DELETE', `/w/${ws}/calendar/google`)).status).toBe(204)
    expect(requests.some((p) => p.url.startsWith('https://oauth2.googleapis.com/revoke'))).toBe(true)
    expect(await situation()).toMatchObject({ conectada: false, eventos: [] })
    dailyStart = Date.now()
  })
})
