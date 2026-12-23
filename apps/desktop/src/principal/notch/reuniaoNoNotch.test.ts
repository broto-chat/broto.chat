import { describe, expect, test } from 'bun:test'
import type { EntradaNotch, EventoAgenda } from '@broto/tipos'
import {
  type AcaoNaPagina,
  CHAMADA_APOS_MS,
  CONVITE_ATE_DEPOIS_MS,
  FIM_APOS_MS,
  PARA_SOZINHO_MS,
  ReuniaoNoNotch,
  SILENCIO_CHAMADA_MS,
} from './reuniaoNoNotch'

function monta() {
  let t = 1_000_000
  const fila: { em: number; fn: () => void; vivo: boolean }[] = []
  const enviadas: EntradaNotch[] = []
  const pagina: AcaoNaPagina[] = []
  const links: string[] = []
  let janelas = 0
  const r = new ReuniaoNoNotch({
    envia: (m) => enviadas.push(m),
    pagina: (a) => pagina.push(a),
    abreLink: (u) => links.push(u),
    abreJanela: () => janelas++,
    registra: () => {},
    agora: () => t,
    espera: (ms, fn) => {
      const x = { em: t + ms, fn, vivo: true }
      fila.push(x)
      return () => {
        x.vivo = false
      }
    },
  })
  const anda = (ms: number) => {
    t += ms
    for (const x of fila.filter((y) => y.vivo && y.em <= t)) {
      x.vivo = false
      x.fn()
    }
  }
  const convite = () => [...enviadas].reverse().find((m) => m.tipo === 'convite')
  return { r, enviadas, pagina, links, anda, convite, janelas: () => janelas, agora: () => t }
}

const evento = (o: Partial<EventoAgenda> = {}): EventoAgenda => ({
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

const gravando = {
  estado: 'gravando' as const,
  titulo: 'Daily',
  decorrido: 12,
  nivel: 4,
  chamada: true,
  falas: [{ eu: true, texto: 'Bom dia' }],
}

describe('meeting in the notch', () => {
  test('a calendar meeting becomes an invite; joining and recording opens the call and records through the page', () => {
    const m = monta()
    m.r.eventoComecando(evento())
    expect(m.convite()).toMatchObject({
      convite: { id: 'daily1', motivo: 'agenda', titulo: 'Product daily', link: true },
    })
    m.r.saida({ v: 1, tipo: 'gravar', id: 'daily1', entrar: true })
    expect(m.links).toEqual(['https://meet.google.com/abc-defg-hij'])
    expect(m.pagina).toEqual([{ tipo: 'gravar', eventoId: 'daily1', titulo: 'Product daily' }])
    expect(m.convite()).toEqual({ v: 1, tipo: 'convite', convite: null })
  })

  test('the invite disappears 10 minutes after the start, and a dismissed one does not come back', () => {
    const m = monta()
    m.r.eventoComecando(evento())
    m.anda(60_000 + CONVITE_ATE_DEPOIS_MS)
    expect(m.convite()?.tipo === 'convite' && m.convite()).toMatchObject({ convite: null })
    m.r.eventoComecando(evento())
    m.r.saida({ v: 1, tipo: 'dispensar', id: 'daily1' })
    const antes = m.enviadas.length
    m.r.eventoComecando(evento())
    expect(m.enviadas.length).toBe(antes)
  })

  test('microphone in use for a while becomes "looks like a call"; stopping use removes the invite', () => {
    const m = monta()
    m.r.saida({ v: 1, tipo: 'microfone', emUso: true })
    m.anda(CHAMADA_APOS_MS - 1)
    expect(m.convite()).toBeUndefined()
    m.anda(1)
    expect(m.convite()).toMatchObject({
      convite: { motivo: 'chamada', titulo: 'Looks like a call', link: false },
    })
    m.r.saida({ v: 1, tipo: 'microfone', emUso: false })
    expect(m.convite()).toEqual({ v: 1, tipo: 'convite', convite: null })
  })

  test('the microphone of Broto itself, recording or dictating, does not count as a call', () => {
    const m = monta()
    m.r.estadoDaPagina({ reuniao: null, microfone: true })
    m.r.saida({ v: 1, tipo: 'microfone', emUso: true })
    m.anda(CHAMADA_APOS_MS)
    expect(m.convite()).toBeUndefined()
    m.r.estadoDaPagina({ reuniao: gravando, microfone: true })
    m.r.saida({ v: 1, tipo: 'microfone', emUso: true })
    m.anda(CHAMADA_APOS_MS)
    expect(m.convite()).toBeUndefined()
  })

  test('dismissing a call silences it for half an hour', () => {
    const m = monta()
    m.r.saida({ v: 1, tipo: 'microfone', emUso: true })
    m.anda(CHAMADA_APOS_MS)
    const c = m.convite()
    const id = c?.tipo === 'convite' ? (c.convite?.id ?? '') : ''
    m.r.saida({ v: 1, tipo: 'dispensar', id })
    m.r.saida({ v: 1, tipo: 'microfone', emUso: false })
    m.r.saida({ v: 1, tipo: 'microfone', emUso: true })
    m.anda(CHAMADA_APOS_MS)
    expect(m.convite()).toEqual({ v: 1, tipo: 'convite', convite: null })
    m.r.saida({ v: 1, tipo: 'microfone', emUso: false })
    m.anda(SILENCIO_CHAMADA_MS)
    m.r.saida({ v: 1, tipo: 'microfone', emUso: true })
    m.anda(CHAMADA_APOS_MS)
    expect(m.convite()).toMatchObject({ convite: { motivo: 'chamada' } })
  })

  test('the page state goes to the notch trimmed to the format; ready notes become a notice', () => {
    const m = monta()
    m.r.eventoComecando(evento())
    m.r.estadoDaPagina({
      reuniao: {
        ...gravando,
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
    m.r.eventoComecando(evento({ id: 'outra' }))
    expect(m.convite()).toEqual({ v: 1, tipo: 'convite', convite: null })
    m.r.saida({ v: 1, tipo: 'gravar', id: null, entrar: false })
    expect(m.pagina).toEqual([])
    m.r.saida({ v: 1, tipo: 'terminar' })
    expect(m.pagina).toEqual([{ tipo: 'terminar' }])
    m.r.estadoDaPagina({ reuniao: null, microfone: false, pronta: 'Daily' })
    expect(m.enviadas.at(-1)).toEqual({
      v: 1,
      tipo: 'reacao',
      agente: 'broto',
      reacao: 'entrega',
      texto: 'Notas prontas: Daily',
    })
    m.r.saida({ v: 1, tipo: 'abrirReuniao' })
    expect(m.janelas()).toBe(1)
    expect(m.pagina.at(-1)).toEqual({ tipo: 'abrir' })
  })
})

describe('the call through the app that uses the microphone', () => {
  const zoom = { id: 'us.zoom.xos', nome: 'zoom.us' }
  const ditado = { id: 'com.superwhisper.macos', nome: 'superwhisper' }

  test('invites with the app name; dictation is not a call; the same app only again after 10 min', () => {
    const { r, anda, convite } = monta()
    r.saida({ v: 1, tipo: 'microfone', emUso: true, apps: [ditado] })
    anda(CHAMADA_APOS_MS + 1)
    expect(convite()).toBeUndefined()
    r.saida({ v: 1, tipo: 'microfone', emUso: true, apps: [zoom] })
    anda(CHAMADA_APOS_MS + 1)
    const c = convite()
    expect(c?.tipo === 'convite' && c.convite).toMatchObject({
      motivo: 'chamada',
      titulo: 'Looks like a call in zoom.us',
      app: 'zoom.us',
    })
    // the person dismisses; Zoom releases and grabs the microphone again right after: no question
    if (c?.tipo === 'convite' && c.convite) r.saida({ v: 1, tipo: 'dispensar', id: c.convite.id })
    r.saida({ v: 1, tipo: 'microfone', emUso: false, apps: [] })
    r.saida({ v: 1, tipo: 'microfone', emUso: true, apps: [zoom] })
    anda(CHAMADA_APOS_MS + 1)
    const d = convite()
    expect(d?.tipo === 'convite' && d.convite).toBeNull()
  })

  test('not asking again for an app saves the choice', () => {
    const ignorados: string[] = []
    const t = { agora: 5_000_000 }
    const fila: { em: number; fn: () => void; vivo: boolean }[] = []
    const enviadas: EntradaNotch[] = []
    const r2 = new ReuniaoNoNotch({
      envia: (m) => enviadas.push(m),
      pagina: () => {},
      abreLink: () => {},
      abreJanela: () => {},
      registra: () => {},
      ignorados: () => ignorados,
      ignora: (a) => ignorados.push(a.id),
      agora: () => t.agora,
      espera: (ms, fn) => {
        const x = { em: t.agora + ms, fn, vivo: true }
        fila.push(x)
        return () => {
          x.vivo = false
        }
      },
    })
    const anda2 = (ms: number) => {
      t.agora += ms
      for (const x of fila.filter((y) => y.vivo && y.em <= t.agora)) {
        x.vivo = false
        x.fn()
      }
    }
    r2.saida({ v: 1, tipo: 'microfone', emUso: true, apps: [zoom] })
    anda2(CHAMADA_APOS_MS + 1)
    const c = [...enviadas].reverse().find((m) => m.tipo === 'convite')
    if (c?.tipo !== 'convite' || !c.convite) throw new Error('no invite')
    r2.saida({ v: 1, tipo: 'ignorar', id: c.convite.id })
    expect(ignorados).toEqual(['us.zoom.xos'])
    // not even after 10 min
    anda2(SILENCIO_CHAMADA_MS + 1)
    r2.saida({ v: 1, tipo: 'microfone', emUso: false, apps: [] })
    r2.saida({ v: 1, tipo: 'microfone', emUso: true, apps: [zoom] })
    anda2(CHAMADA_APOS_MS + 1)
    const d = [...enviadas].reverse().find((m) => m.tipo === 'convite')
    expect(d?.tipo === 'convite' && d.convite).toBeNull()
  })

  test('while recording, the call app releases the microphone: asks if it ended and stops by itself in 30 s', () => {
    const { r, anda, convite, pagina } = monta()
    r.saida({ v: 1, tipo: 'microfone', emUso: true, apps: [zoom] })
    r.estadoDaPagina({ reuniao: gravando, microfone: true })
    // Zoom releases and returns in 3 s (headset swap): nothing happens
    r.saida({ v: 1, tipo: 'microfone', emUso: true, apps: [] })
    anda(3000)
    r.saida({ v: 1, tipo: 'microfone', emUso: true, apps: [zoom] })
    anda(FIM_APOS_MS)
    expect(convite()).toBeUndefined()
    // now it leaves for good
    r.saida({ v: 1, tipo: 'microfone', emUso: true, apps: [] })
    anda(FIM_APOS_MS + 1)
    const c = convite()
    expect(c?.tipo === 'convite' && c.convite?.motivo).toBe('fim')
    anda(PARA_SOZINHO_MS + 1)
    expect(pagina).toEqual([{ tipo: 'terminar' }])
  })

  test('"keep recording" does not ask again in this recording', () => {
    const { r, anda, convite, pagina } = monta()
    r.saida({ v: 1, tipo: 'microfone', emUso: true, apps: [zoom] })
    r.estadoDaPagina({ reuniao: gravando, microfone: true })
    r.saida({ v: 1, tipo: 'microfone', emUso: true, apps: [] })
    anda(FIM_APOS_MS + 1)
    const c = convite()
    if (c?.tipo !== 'convite' || !c.convite) throw new Error('no question')
    r.saida({ v: 1, tipo: 'dispensar', id: c.convite.id })
    anda(PARA_SOZINHO_MS + 1)
    expect(pagina).toEqual([])
  })
})
