import { describe, expect, test } from 'bun:test'
import type { EventSchedule, NotchInput } from '@broto/types'
import {
  AFTER_CALL_MS,
  AFTER_END_MS,
  CALL_SILENCE_MS,
  INVITE_UNTIL_AFTER_MS,
  MeetingInNotch,
  type PageAction,
  STOPS_ALONE_MS,
} from './notchMeeting'

function build() {
  let t = 1_000_000
  const queue: { em: number; fn: () => void; vivo: boolean }[] = []
  const sent: NotchInput[] = []
  const page: PageAction[] = []
  const links: string[] = []
  let windows = 0
  const r = new MeetingInNotch({
    envia: (m) => sent.push(m),
    pagina: (a) => page.push(a),
    abreLink: (u) => links.push(u),
    abreJanela: () => windows++,
    registra: () => {},
    agora: () => t,
    espera: (ms, fn) => {
      const x = { em: t + ms, fn, vivo: true }
      queue.push(x)
      return () => {
        x.vivo = false
      }
    },
  })
  const anda = (ms: number) => {
    t += ms
    for (const x of queue.filter((y) => y.vivo && y.em <= t)) {
      x.vivo = false
      x.fn()
    }
  }
  const invite = () => [...sent].reverse().find((m) => m.tipo === 'convite')
  return {
    r,
    enviadas: sent,
    pagina: page,
    links,
    anda,
    convite: invite,
    janelas: () => windows,
    agora: () => t,
  }
}

const event = (o: Partial<EventSchedule> = {}): EventSchedule => ({
  id: 'daily1',
  titulo: 'Product daily',
  inicio: 1_000_000 + 60_000,
  fim: 1_000_000 + 16 * 60_000,
  diaInteiro: false,
  link: 'https://meet.google.com/abc-defg-hij',
  participantes: [
    { nome: null, email: 'a@x.com' },
    { nome: null, email: 'b@x.com' },
  ],
  recusado: false,
  reuniaoId: null,
  ...o,
})

const recording = {
  estado: 'gravando' as const,
  titulo: 'Daily',
  decorrido: 12,
  nivel: 4,
  chamada: true,
  falas: [{ eu: true, texto: 'Bom dia' }],
}

describe('meeting in the notch', () => {
  test('a calendar meeting becomes an invite; joining and recording opens the call and records through the page', () => {
    const m = build()
    m.r.startingEvent(event())
    expect(m.convite()).toMatchObject({
      convite: { id: 'daily1', motivo: 'agenda', titulo: 'Product daily', link: true },
    })
    m.r.output({ v: 1, tipo: 'gravar', id: 'daily1', entrar: true })
    expect(m.links).toEqual(['https://meet.google.com/abc-defg-hij'])
    expect(m.pagina).toEqual([{ tipo: 'gravar', eventoId: 'daily1', titulo: 'Product daily' }])
    expect(m.convite()).toEqual({ v: 1, tipo: 'convite', convite: null })
  })

  test('the invite disappears 10 minutes after the start, and a dismissed one does not come back', () => {
    const m = build()
    m.r.startingEvent(event())
    m.anda(60_000 + INVITE_UNTIL_AFTER_MS)
    expect(m.convite()?.tipo === 'convite' && m.convite()).toMatchObject({ convite: null })
    m.r.startingEvent(event())
    m.r.output({ v: 1, tipo: 'dispensar', id: 'daily1' })
    const before = m.enviadas.length
    m.r.startingEvent(event())
    expect(m.enviadas.length).toBe(before)
  })

  test('microphone in use for a while becomes "looks like a call"; stopping use removes the invite', () => {
    const m = build()
    m.r.output({ v: 1, tipo: 'microfone', emUso: true })
    m.anda(AFTER_CALL_MS - 1)
    expect(m.convite()).toBeUndefined()
    m.anda(1)
    expect(m.convite()).toMatchObject({
      convite: { motivo: 'chamada', titulo: 'Looks like a call', link: false },
    })
    m.r.output({ v: 1, tipo: 'microfone', emUso: false })
    expect(m.convite()).toEqual({ v: 1, tipo: 'convite', convite: null })
  })

  test('the microphone of Broto itself, recording or dictating, does not count as a call', () => {
    const m = build()
    m.r.pageState({ reuniao: null, microfone: true })
    m.r.output({ v: 1, tipo: 'microfone', emUso: true })
    m.anda(AFTER_CALL_MS)
    expect(m.convite()).toBeUndefined()
    m.r.pageState({ reuniao: recording, microfone: true })
    m.r.output({ v: 1, tipo: 'microfone', emUso: true })
    m.anda(AFTER_CALL_MS)
    expect(m.convite()).toBeUndefined()
  })

  test('dismissing a call silences it for half an hour', () => {
    const m = build()
    m.r.output({ v: 1, tipo: 'microfone', emUso: true })
    m.anda(AFTER_CALL_MS)
    const c = m.convite()
    const id = c?.tipo === 'convite' ? (c.convite?.id ?? '') : ''
    m.r.output({ v: 1, tipo: 'dispensar', id })
    m.r.output({ v: 1, tipo: 'microfone', emUso: false })
    m.r.output({ v: 1, tipo: 'microfone', emUso: true })
    m.anda(AFTER_CALL_MS)
    expect(m.convite()).toEqual({ v: 1, tipo: 'convite', convite: null })
    m.r.output({ v: 1, tipo: 'microfone', emUso: false })
    m.anda(CALL_SILENCE_MS)
    m.r.output({ v: 1, tipo: 'microfone', emUso: true })
    m.anda(AFTER_CALL_MS)
    expect(m.convite()).toMatchObject({ convite: { motivo: 'chamada' } })
  })

  test('the page state goes to the notch trimmed to the format; ready notes become a notice', () => {
    const m = build()
    m.r.startingEvent(event())
    m.r.pageState({
      reuniao: {
        ...recording,
        titulo: `Planning ${'x'.repeat(200)}`,
        falas: [1, 2, 3, 4].map((n) => ({ eu: false, texto: `speech\n${n}` })),
      },
      microfone: true,
    })
    // recording started: the invite goes away
    expect(m.enviadas.some((x) => x.tipo === 'convite' && x.convite === null)).toBe(true)
    const r = [...m.enviadas].reverse().find((x) => x.tipo === 'reuniao')
    expect(r?.tipo === 'reuniao' && r.reuniao?.titulo.length).toBe(80)
    expect(r?.tipo === 'reuniao' && r.reuniao?.falas.map((f) => f.texto)).toEqual([
      'speech 2',
      'speech 3',
      'speech 4',
    ])
    // while recording, a new invite does not come in, and recording again does not record
    m.r.startingEvent(event({ id: 'outra' }))
    expect(m.convite()).toEqual({ v: 1, tipo: 'convite', convite: null })
    m.r.output({ v: 1, tipo: 'gravar', id: null, entrar: false })
    expect(m.pagina).toEqual([])
    m.r.output({ v: 1, tipo: 'terminar' })
    expect(m.pagina).toEqual([{ tipo: 'terminar' }])
    m.r.pageState({ reuniao: null, microfone: false, pronta: 'Daily' })
    expect(m.enviadas.at(-1)).toEqual({
      v: 1,
      tipo: 'reacao',
      agente: 'broto',
      reacao: 'entrega',
      texto: 'Notas prontas: Daily',
    })
    m.r.output({ v: 1, tipo: 'abrirReuniao' })
    expect(m.janelas()).toBe(1)
    expect(m.pagina.at(-1)).toEqual({ tipo: 'abrir' })
  })
})

describe('the call through the app that uses the microphone', () => {
  const zoom = { id: 'us.zoom.xos', nome: 'zoom.us' }
  const dictation = { id: 'com.superwhisper.macos', nome: 'superwhisper' }

  test('invites with the app name; dictation is not a call; the same app only again after 10 min', () => {
    const { r, anda, convite } = build()
    r.output({ v: 1, tipo: 'microfone', emUso: true, apps: [dictation] })
    anda(AFTER_CALL_MS + 1)
    expect(convite()).toBeUndefined()
    r.output({ v: 1, tipo: 'microfone', emUso: true, apps: [zoom] })
    anda(AFTER_CALL_MS + 1)
    const c = convite()
    expect(c?.tipo === 'convite' && c.convite).toMatchObject({
      motivo: 'chamada',
      titulo: 'Looks like a call in zoom.us',
      app: 'zoom.us',
    })
    // the person dismisses; Zoom releases and grabs the microphone again right after: no question
    if (c?.tipo === 'convite' && c.convite) r.output({ v: 1, tipo: 'dispensar', id: c.convite.id })
    r.output({ v: 1, tipo: 'microfone', emUso: false, apps: [] })
    r.output({ v: 1, tipo: 'microfone', emUso: true, apps: [zoom] })
    anda(AFTER_CALL_MS + 1)
    const d = convite()
    expect(d?.tipo === 'convite' && d.convite).toBeNull()
  })

  test('not asking again for an app saves the choice', () => {
    const ignorados: string[] = []
    const t = { agora: 5_000_000 }
    const queue: { em: number; fn: () => void; vivo: boolean }[] = []
    const sent: NotchInput[] = []
    const r2 = new MeetingInNotch({
      envia: (m) => sent.push(m),
      pagina: () => {},
      abreLink: () => {},
      abreJanela: () => {},
      registra: () => {},
      ignorados: () => ignorados,
      ignora: (a) => ignorados.push(a.id),
      agora: () => t.agora,
      espera: (ms, fn) => {
        const x = { em: t.agora + ms, fn, vivo: true }
        queue.push(x)
        return () => {
          x.vivo = false
        }
      },
    })
    const anda2 = (ms: number) => {
      t.agora += ms
      for (const x of queue.filter((y) => y.vivo && y.em <= t.agora)) {
        x.vivo = false
        x.fn()
      }
    }
    r2.output({ v: 1, tipo: 'microfone', emUso: true, apps: [zoom] })
    anda2(AFTER_CALL_MS + 1)
    const c = [...sent].reverse().find((m) => m.tipo === 'convite')
    if (c?.tipo !== 'convite' || !c.convite) throw new Error('no invite')
    r2.output({ v: 1, tipo: 'ignorar', id: c.convite.id })
    expect(ignorados).toEqual(['us.zoom.xos'])
    // not even after 10 min
    anda2(CALL_SILENCE_MS + 1)
    r2.output({ v: 1, tipo: 'microfone', emUso: false, apps: [] })
    r2.output({ v: 1, tipo: 'microfone', emUso: true, apps: [zoom] })
    anda2(AFTER_CALL_MS + 1)
    const d = [...sent].reverse().find((m) => m.tipo === 'convite')
    expect(d?.tipo === 'convite' && d.convite).toBeNull()
  })

  test('while recording, the call app releases the microphone: asks if it ended and stops by itself in 30 s', () => {
    const { r, anda, convite, pagina } = build()
    r.output({ v: 1, tipo: 'microfone', emUso: true, apps: [zoom] })
    r.pageState({ reuniao: recording, microfone: true })
    // Zoom releases and returns in 3 s (headset swap): nothing happens
    r.output({ v: 1, tipo: 'microfone', emUso: true, apps: [] })
    anda(3000)
    r.output({ v: 1, tipo: 'microfone', emUso: true, apps: [zoom] })
    anda(AFTER_END_MS)
    expect(convite()).toBeUndefined()
    // now it leaves for good
    r.output({ v: 1, tipo: 'microfone', emUso: true, apps: [] })
    anda(AFTER_END_MS + 1)
    const c = convite()
    expect(c?.tipo === 'convite' && c.convite?.motivo).toBe('fim')
    anda(STOPS_ALONE_MS + 1)
    expect(pagina).toEqual([{ tipo: 'terminar' }])
  })

  test('"keep recording" does not ask again in this recording', () => {
    const { r, anda, convite, pagina } = build()
    r.output({ v: 1, tipo: 'microfone', emUso: true, apps: [zoom] })
    r.pageState({ reuniao: recording, microfone: true })
    r.output({ v: 1, tipo: 'microfone', emUso: true, apps: [] })
    anda(AFTER_END_MS + 1)
    const c = convite()
    if (c?.tipo !== 'convite' || !c.convite) throw new Error('no question')
    r.output({ v: 1, tipo: 'dispensar', id: c.convite.id })
    anda(STOPS_ALONE_MS + 1)
    expect(pagina).toEqual([])
  })
})
