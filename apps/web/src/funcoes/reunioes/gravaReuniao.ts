import {
  MAXIMUM_MEETING_MS,
  MAXIMUM_MEETING_SNIPPET_MS,
  type Meeting,
  MINIMUM_MEETING_SNIPPET_MS,
  type SpeechSide,
  TARGET_MEETING_SNIPPET_MS,
} from '@broto/types'
import { useSyncExternalStore } from 'react'
import { ApiError, api } from '../../cliente/api'
import { listenNotices } from '../../cliente/store'
import { currentLanguage, t } from '../../comum/i18n'
import { listenFlow, prepareDictation } from '../../comum/liveDictation'
import { DICTATION_RATE, encodeWav, Resampler, Slicer } from '../../primitivas/dictation'
import { noticesNotify } from '../../primitivas/Notices'
import {
  AVISO_DISCO_CHEIO,
  AVISO_GUARDADOS_AO_TERMINAR,
  AVISO_SEM_CONEXAO,
  destinoDaFalha,
  ESPERA_DISCO_CHEIO_MS,
} from './envioDeTrechos'
import { esqueceTrecho, guardaTrecho, trechosGuardados } from './trechosGuardados'

export const tituloDeAgora = () =>
  t('meetings.defaultTitle', {
    date: new Date().toLocaleString(currentLanguage(), {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }),
  })

export type SituacaoFonte = 'ouvindo' | 'religando' | 'sem-som' | 'recusado' | 'parou' | 'desligado'

export interface GravacaoReuniao {
  ws: string
  reuniaoId: string
  titulo: string
  falas: { eu: boolean; texto: string }[]
  inicio: number
  decorrido: number
  fontes: Record<SpeechSide, SituacaoFonte>
  pendentes: number
  niveis: Record<SpeechSide, number>
  terminando: boolean
  aviso: string | null
}

interface Lado {
  fecha: () => void
  reamostrador: Resampler | null
  fatiador: Slicer
  fila: ItemDaFila[]
  enviando: boolean
  deslocamento: number
}

const novoFatiador = () =>
  new Slicer({
    pausaMs: 600,
    antesMs: 600,
    minimoMs: MINIMUM_MEETING_SNIPPET_MS,
    alvoMs: TARGET_MEETING_SNIPPET_MS,
    maximoMs: MAXIMUM_MEETING_SNIPPET_MS,
  })

interface ItemDaFila {
  id: string
  inicio: number
  fim: number
  wav: Uint8Array<ArrayBuffer>
}

function poeNaFila(quem: SpeechSide, l: Lado, t: { inicio: number; audio: Float32Array }) {
  const g = atual
  if (!g) return
  const inicio = ((t.inicio + l.deslocamento) / DICTATION_RATE) * 1000
  const item: ItemDaFila = {
    id: novoIdDeTrecho(),
    inicio,
    fim: inicio + (t.audio.length / DICTATION_RATE) * 1000,
    wav: encodeWav(t.audio, DICTATION_RATE) as Uint8Array<ArrayBuffer>,
  }
  l.fila.push(item)
  void guardaTrecho({ ...item, ws: g.ws, reuniaoId: g.reuniaoId, quem, em: Date.now() })
}
const novoIdDeTrecho = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`

let atual: GravacaoReuniao | null = null
const lados: Partial<Record<SpeechSide, Lado>> = {}
let relogio: ReturnType<typeof setInterval> | null = null
const ouvintes = new Set<() => void>()

const muda = (d: Partial<GravacaoReuniao> | null) => {
  atual = d === null ? null : atual ? { ...atual, ...d } : null
  for (const f of ouvintes) f()
}
const conta = () =>
  Object.values(lados).reduce((n, l) => n + (l?.fila.length ?? 0) + (l?.enviando ? 1 : 0), 0)

export function useGravacaoReuniao(): GravacaoReuniao | null {
  return useSyncExternalStore(
    (f) => {
      ouvintes.add(f)
      return () => ouvintes.delete(f)
    },
    () => atual,
  )
}

export const noAppDoComputador = () => typeof window !== 'undefined' && 'brotoApp' in window

let discoCheioAte = 0
let ficouGuardado = false

async function envia(quem: SpeechSide) {
  const l = lados[quem]
  const g = atual
  if (!l || !g || l.enviando) return
  l.enviando = true
  try {
    while (l.fila.length) {
      const item = l.fila[0] as Lado['fila'][number]
      let tentativas = 0
      while (Date.now() >= discoCheioAte) {
        try {
          await api.trechoReuniao(g.ws, g.reuniaoId, {
            quem,
            inicio: item.inicio,
            fim: item.fim,
            wav: item.wav,
          })
          void esqueceTrecho(item.id)
          if (atual?.aviso) muda({ aviso: null })
          if (ficouGuardado) {
            ficouGuardado = false
            void reenviaGuardados()
          }
          break
        } catch (e) {
          const destino = destinoDaFalha(e instanceof ApiError ? e.status : null, ++tentativas)
          if (destino === 'descarta') {
            muda({ aviso: (e as Error).message })
            for (const x of l.fila) void esqueceTrecho(x.id)
            l.fila.length = 0
            return
          }
          if (destino === 'disco_cheio') {
            discoCheioAte = Date.now() + ESPERA_DISCO_CHEIO_MS
            ficouGuardado = true
            muda({ aviso: t(AVISO_DISCO_CHEIO) })
            break
          }
          if (destino === 'guarda') {
            ficouGuardado = true
            muda({ aviso: t(AVISO_SEM_CONEXAO) })
            break
          }
          await new Promise((ok) => setTimeout(ok, 1000 * tentativas))
        }
      }
      l.fila.shift()
      muda({ pendentes: conta() })
    }
  } finally {
    l.enviando = false
    muda({ pendentes: conta() })
  }
}

const niveis: Record<SpeechSide, number> = { eu: 0, outros: 0 }
let mostrouNivel = 0

function ouve(quem: SpeechSide, cru: Float32Array, taxa: number) {
  const l = lados[quem]
  if (!l || atual?.terminando) return
  let soma = 0
  for (const v of cru) soma += v * v
  niveis[quem] = Math.min(1, Math.sqrt(Math.sqrt(soma / Math.max(1, cru.length))) * 1.6)
  if (Date.now() - mostrouNivel > 120) {
    mostrouNivel = Date.now()
    muda({ niveis: { ...niveis } })
  }
  l.reamostrador ??= new Resampler(taxa)
  for (const t of l.fatiador.pushWithPosition(l.reamostrador.push(cru))) poeNaFila(quem, l, t)
  if (l.fila.length) {
    muda({ pendentes: conta() })
    void envia(quem)
  }
}

async function liga(quem: SpeechSide, stream: MediaStream) {
  const antes = lados[quem]
  const l: Lado = {
    fecha: () => {},
    reamostrador: null,
    fatiador: novoFatiador(),
    fila: antes?.fila ?? [],
    enviando: antes?.enviando ?? false,
    deslocamento: atual ? Math.max(0, Math.round(((Date.now() - atual.inicio) / 1000) * DICTATION_RATE)) : 0,
  }
  lados[quem] = l
  l.fecha = await listenFlow(stream, (x, taxa) => ouve(quem, x, taxa))
  if (quem === 'outros') vigiaSomDaChamada(stream)
}

interface PonteSom {
  comeca: () => Promise<boolean>
  para: () => Promise<void>
  aoEstado: (f: (e: unknown) => void) => () => void
  aoAudio: (f: (ms: number, pcm: Uint8Array) => void) => () => void
}
const ponteSom = (): PonteSom | undefined =>
  (window as { brotoApp?: { plataforma?: string; som?: PonteSom } }).brotoApp?.som

type EstadoNativo = { estado: 'ouvindo' | 'religando' | 'sem-permissao' | 'indisponivel'; fone: boolean }
const leEstadoNativo = (e: unknown): EstadoNativo | null => {
  if (typeof e !== 'object' || e === null) return null
  const x = e as Record<string, unknown>
  return ['ouvindo', 'religando', 'sem-permissao', 'indisponivel'].includes(x.estado as string)
    ? { estado: x.estado as EstadoNativo['estado'], fone: x.fone === true }
    : null
}
const SITUACAO_NATIVA: Record<EstadoNativo['estado'], SituacaoFonte> = {
  ouvindo: 'ouvindo',
  religando: 'religando',
  'sem-permissao': 'recusado',
  indisponivel: 'desligado',
}

export function silencioAntes(recebidas: number, ms: number, taxa = DICTATION_RATE): number {
  const alvo = Math.round((ms / 1000) * taxa)
  const falta = alvo - recebidas
  if (falta < taxa / 10) return 0
  return Math.min(falta, taxa * 600)
}

let somNativo: { solta: () => void; fone: boolean } | null = null
let inicioNativo = 0

async function abreSomNativo(): Promise<{ situacao: SituacaoFonte; fone: boolean } | null> {
  const ponte = ponteSom()
  if (!ponte) return null
  let primeiro: (e: EstadoNativo | null) => void = () => {}
  const chegou = new Promise<EstadoNativo | null>((ok) => {
    primeiro = ok
  })
  const tira = ponte.aoEstado((e) => primeiro(leEstadoNativo(e)))
  inicioNativo = Date.now()
  const ligou = await ponte.comeca().catch(() => false)
  const estado = ligou
    ? await Promise.race([chegou, new Promise<null>((ok) => setTimeout(() => ok(null), 3000))])
    : null
  tira()
  if (!estado || estado.estado === 'indisponivel') {
    void ponte.para().catch(() => {})
    return null
  }
  return { situacao: SITUACAO_NATIVA[estado.estado], fone: estado.fone }
}

function ligaNativo(fone: boolean) {
  const ponte = ponteSom()
  if (!ponte) return
  const l: Lado = {
    fecha: () => {},
    reamostrador: null,
    fatiador: novoFatiador(),
    fila: lados.outros?.fila ?? [],
    enviando: lados.outros?.enviando ?? false,
    deslocamento: atual
      ? Math.max(0, Math.round(((inicioNativo - atual.inicio) / 1000) * DICTATION_RATE))
      : 0,
  }
  lados.outros = l
  let recebidas = 0
  const tiraAudio = ponte.aoAudio((ms, pcm) => {
    if (lados.outros !== l) return
    const n = Math.floor(pcm.byteLength / 2)
    const dados = new DataView(pcm.buffer, pcm.byteOffset, n * 2)
    const silencio = silencioAntes(recebidas, ms)
    const x = new Float32Array(silencio + n)
    for (let i = 0; i < n; i++) x[silencio + i] = dados.getInt16(i * 2, true) / 32768
    recebidas += x.length
    ouve('outros', x, DICTATION_RATE)
  })
  const tiraEstado = ponte.aoEstado((e) => {
    const s = leEstadoNativo(e)
    if (!s || !atual || atual.terminando || lados.outros !== l) return
    if (s.estado === 'indisponivel') {
      somNativo?.solta()
      somNativo = null
      void religaSomDaChamada(false)
      return
    }
    if (atual.fontes.outros !== SITUACAO_NATIVA[s.estado])
      muda({ fontes: { ...atual.fontes, outros: SITUACAO_NATIVA[s.estado] } })
  })
  somNativo = {
    fone,
    solta: () => {
      tiraAudio()
      tiraEstado()
      void ponte.para().catch(() => {})
    },
  }
  l.fecha = () => {
    somNativo?.solta()
    somNativo = null
  }
}

const MUDO_MAXIMO_MS = 4000
const RELIGAR_TENTATIVAS = 3
let religando = false
let tentativasDeReligar = 0

function vigiaSomDaChamada(stream: MediaStream) {
  const faixa = stream.getAudioTracks()[0]
  if (!faixa) return
  let mudo: ReturnType<typeof setTimeout> | null = null
  const caiu = () => {
    if (mudo) clearTimeout(mudo)
    mudo = null
    if (!lados.outros || !atual || atual.terminando) return
    if (noAppDoComputador()) void religaSomDaChamada(false)
    else muda({ fontes: { ...atual.fontes, outros: 'parou' } })
  }
  faixa.addEventListener('ended', caiu)
  faixa.addEventListener('mute', () => {
    if (!mudo) mudo = setTimeout(caiu, MUDO_MAXIMO_MS)
  })
  faixa.addEventListener('unmute', () => {
    if (mudo) clearTimeout(mudo)
    mudo = null
  })
}

export async function religaSomDaChamada(daPessoa = true): Promise<boolean> {
  const g = atual
  if (!g || g.terminando || religando) return false
  if (!daPessoa && ++tentativasDeReligar > RELIGAR_TENTATIVAS) {
    muda({ fontes: { ...g.fontes, outros: 'parou' } })
    return false
  }
  religando = true
  try {
    if (somNativo) {
      const l = lados.outros
      l?.fecha()
      const nativo = await abreSomNativo()
      if (nativo && atual && !atual.terminando && atual.reuniaoId === g.reuniaoId) {
        ligaNativo(nativo.fone)
        muda({ fontes: { ...atual.fontes, outros: nativo.situacao } })
        return true
      }
    }
    const l = lados.outros
    if (l) {
      l.fecha()
      const aberto = l.fatiador.closeWithPosition()
      if (aberto) poeNaFila('outros', l, aberto)
      if (l.fila.length) void envia('outros')
    }
    const chamada = await abreSomDaChamada()
    if (!atual || atual.terminando || atual.reuniaoId !== g.reuniaoId) {
      for (const t of chamada.stream?.getTracks() ?? []) t.stop()
      return false
    }
    if (!chamada.stream) {
      muda({ fontes: { ...atual.fontes, outros: 'parou' } })
      return false
    }
    await liga('outros', chamada.stream)
    if (daPessoa) tentativasDeReligar = 0
    muda({ fontes: { ...atual.fontes, outros: 'ouvindo' } })
    return true
  } finally {
    religando = false
  }
}

async function abreSomDaChamada(): Promise<{ stream: MediaStream | null; situacao: SituacaoFonte }> {
  if (!navigator.mediaDevices?.getDisplayMedia) return { stream: null, situacao: 'desligado' }
  try {
    const s = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 1, width: 320, height: 180 },
      audio: true,
    })
    return situacaoDoSom(s, noAppDoComputador())
  } catch {
    return { stream: null, situacao: 'recusado' }
  }
}

export function situacaoDoSom(
  s: MediaStream,
  noApp: boolean,
): { stream: MediaStream | null; situacao: SituacaoFonte } {
  const audio = s.getAudioTracks().filter((t) => t.readyState !== 'ended')
  const video = s.getVideoTracks()
  if (!audio.length) {
    for (const t of s.getTracks()) t.stop()
    return { stream: null, situacao: noApp ? 'recusado' : 'sem-som' }
  }
  for (const v of video) v.stop()
  return { stream: new MediaStream(audio), situacao: 'ouvindo' }
}

export function comecaReuniao(ws: string, titulo: string, eventoId?: string): Promise<Meeting> {
  return grava(ws, { titulo, ...(eventoId ? { eventoId } : {}) })
}

export function continuaReuniao(ws: string, reuniao: Meeting): Promise<Meeting> {
  return grava(ws, { existente: reuniao })
}

async function grava(
  ws: string,
  o: { titulo: string; eventoId?: string } | { existente: Meeting },
): Promise<Meeting> {
  if (atual) throw new Error(t('meetings.record.alreadyRecording'))
  if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined')
    throw new Error(t('meetings.record.noBrowserAudio'))
  const nativo = await abreSomNativo()
  const chamada = nativo ? { stream: null, situacao: nativo.situacao } : await abreSomDaChamada()
  const solta = () => {
    for (const t of chamada.stream?.getTracks() ?? []) t.stop()
  }
  const { motivo } = await prepareDictation(ws)
  if (motivo) {
    solta()
    if (nativo) void ponteSom()?.para()
    throw new Error(motivo)
  }
  const mic = await navigator.mediaDevices
    .getUserMedia({
      audio: { echoCancellation: !nativo?.fone, noiseSuppression: true, autoGainControl: true },
    })
    .catch(() => null)
  if (!mic && !chamada.stream && !nativo) throw new Error(t('meetings.record.noAccess'))
  let r: Meeting
  try {
    r = 'existente' in o ? o.existente : await api.criaReuniao(ws, o.titulo, o.eventoId)
  } catch (e) {
    for (const t of [...(mic?.getTracks() ?? []), ...(chamada.stream?.getTracks() ?? [])]) t.stop()
    if (nativo) void ponteSom()?.para()
    throw e
  }
  atual = {
    ws,
    reuniaoId: r.id,
    titulo: r.titulo,
    falas: [],
    inicio: 'existente' in o ? o.existente.inicio : nativo ? inicioNativo : Date.now(),
    decorrido: 0,
    fontes: { eu: mic ? 'ouvindo' : 'recusado', outros: chamada.situacao },
    pendentes: 0,
    niveis: { eu: 0, outros: 0 },
    terminando: false,
    aviso: null,
  }
  if (mic) await liga('eu', mic)
  if (nativo) {
    tentativasDeReligar = 0
    ligaNativo(nativo.fone)
  } else if (chamada.stream) {
    tentativasDeReligar = 0
    await liga('outros', chamada.stream)
  }
  muda({})
  relogio = setInterval(() => {
    if (!atual) return
    const decorrido = Date.now() - atual.inicio
    muda({ decorrido })
    if (decorrido >= MAXIMUM_MEETING_MS) void terminaReuniao()
  }, 1000)
  addEventListener('beforeunload', segura)
  paraDeOuvir = listenNotices((a) => {
    if (!atual) return
    if (a.tipo === 'reuniao' && a.reuniao.id === atual.reuniaoId && a.reuniao.titulo !== atual.titulo)
      muda({ titulo: a.reuniao.titulo })
    if (a.tipo === 'reuniao-trecho' && a.reuniaoId === atual.reuniaoId) {
      const falas = a.removido
        ? atual.falas.filter((f) => f.texto !== a.trecho.texto)
        : [...atual.falas, { eu: a.trecho.quem === 'eu', texto: a.trecho.texto }].slice(-3)
      muda({ falas })
    }
  })
  return r
}
let paraDeOuvir: (() => void) | null = null

function segura(e: BeforeUnloadEvent) {
  e.preventDefault()
}

export async function terminaReuniao(): Promise<void> {
  const g = atual
  if (!g || g.terminando) return
  muda({ terminando: true })
  if (relogio) clearInterval(relogio)
  relogio = null
  for (const quem of ['eu', 'outros'] as const) {
    const l = lados[quem]
    if (!l) continue
    l.fecha()
    const ultimo = l.fatiador.closeWithPosition()
    if (ultimo) poeNaFila(quem, l, ultimo)
  }
  muda({ pendentes: conta() })
  await Promise.all((['eu', 'outros'] as const).map((q) => envia(q)))
  while (conta() > 0) await new Promise((ok) => setTimeout(ok, 200))
  removeEventListener('beforeunload', segura)
  paraDeOuvir?.()
  paraDeOuvir = null
  delete lados.eu
  delete lados.outros
  try {
    if (!(await sobraGuardado(g.reuniaoId))) await api.terminaReuniao(g.ws, g.reuniaoId)
  } finally {
    muda(null)
  }
}

export async function sobraGuardado(reuniaoId: string): Promise<boolean> {
  await reenviaGuardados().catch(() => 0)
  const sobra = (await trechosGuardados()).some((t) => t.reuniaoId === reuniaoId)
  if (sobra) noticesNotify(t(AVISO_GUARDADOS_AO_TERMINAR), { erro: true })
  return sobra
}

let reenviando = false
export async function reenviaGuardados(): Promise<number> {
  if (reenviando) return 0
  reenviando = true
  let mandados = 0
  try {
    const naFila = new Set(Object.values(lados).flatMap((l) => l?.fila.map((x) => x.id) ?? []))
    const guardados = (await trechosGuardados()).filter((t) => !naFila.has(t.id)).sort((a, b) => a.em - b.em)
    for (const t of guardados) {
      try {
        await api.trechoReuniao(t.ws, t.reuniaoId, { quem: t.quem, inicio: t.inicio, fim: t.fim, wav: t.wav })
        await esqueceTrecho(t.id)
        mandados++
      } catch (e) {
        if (e instanceof ApiError && [400, 403, 404, 409, 413, 415].includes(e.status))
          await esqueceTrecho(t.id)
        else break
      }
    }
  } finally {
    reenviando = false
  }
  return mandados
}
