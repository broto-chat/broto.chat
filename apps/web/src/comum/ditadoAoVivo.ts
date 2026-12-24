import { DICTATION_LIMIT_MS } from '@broto/tipos'
import { useRef, useState } from 'react'
import { api } from '../cliente/api'
import { useSoltaMicrofoneAoSair } from '../ganchos/microfone'
import { codificaWav, Fatiador, juntaDitos, Reamostrador, TAXA_DITADO } from '../primitivas/ditado'
import { marcaMicrofone } from '../primitivas/microfoneEmUso'
import { t } from './i18n'

export const semSom = () => t('common.dictation.noSound')
export const semFala = () => t('common.dictation.noSpeech')

export async function preparaDitado(ws: string): Promise<{ motivo: string | null; provisorio: boolean }> {
  const v = await api.voz(ws).catch(() => null)
  if (!v) return { motivo: null, provisorio: false }
  if (v.transcreve) return { motivo: null, provisorio: v.local }
  const baixando = v.locais.find((x) => x.situacao.estado === 'baixando')?.situacao
  return {
    motivo:
      baixando?.estado === 'baixando'
        ? t('common.dictation.downloading', {
            pct: Math.floor((100 * baixando.feitos) / Math.max(1, baixando.total)),
          })
        : t('common.dictation.noEngine'),
    provisorio: false,
  }
}

const PROCESSADOR = `registerProcessor('broto-microfone', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(2048); this.n = 0 }
  process(entradas) {
    const c = entradas[0] && entradas[0][0]
    if (c) for (let i = 0; i < c.length; i++) {
      this.b[this.n++] = c[i]
      if (this.n === this.b.length) { this.port.postMessage(this.b); this.b = new Float32Array(2048); this.n = 0 }
    }
    return true
  }
})`

export async function abreMicrofone(recebe: (x: Float32Array, taxa: number) => void): Promise<() => void> {
  if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined')
    throw new Error(t('meetings.record.noBrowserAudio'))
  const stream = await navigator.mediaDevices
    .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    .catch(() => {
      throw new Error(t('common.dictation.noMic'))
    })
  const solta = marcaMicrofone()
  const fecha = await ouveFluxo(stream, recebe).catch((e) => {
    solta()
    throw e
  })
  return () => {
    fecha()
    solta()
  }
}

export async function ouveFluxo(
  stream: MediaStream,
  recebe: (x: Float32Array, taxa: number) => void,
): Promise<() => void> {
  const ctx = new AudioContext()
  const fonte = ctx.createMediaStreamSource(stream)
  let no: AudioNode
  try {
    const url = URL.createObjectURL(new Blob([PROCESSADOR], { type: 'text/javascript' }))
    await ctx.audioWorklet.addModule(url)
    URL.revokeObjectURL(url)
    const w = new AudioWorkletNode(ctx, 'broto-microfone')
    w.port.onmessage = (e) => recebe(e.data as Float32Array, ctx.sampleRate)
    no = w
  } catch {
    const p = ctx.createScriptProcessor(4096, 1, 1)
    p.onaudioprocess = (e) => recebe(e.inputBuffer.getChannelData(0).slice(), ctx.sampleRate)
    no = p
  }
  fonte.connect(no)
  const mudo = ctx.createGain()
  mudo.gain.value = 0
  no.connect(mudo).connect(ctx.destination)
  await ctx.resume().catch(() => {})
  return () => {
    for (const t of stream.getTracks()) t.stop()
    fonte.disconnect()
    no.disconnect()
    void ctx.close().catch(() => {})
  }
}

interface Sessao {
  ws: string
  fecha: () => void
  fatiador: Fatiador
  reamostrador: Reamostrador | null
  fila: { i: number; audio: Float32Array }[]
  ditos: string[]
  proximo: number
  provisorio: string
  provisorioDe: number
  provisorioEm: number
  comProvisorio: boolean
  emVoo: boolean
  inicio: number
  recebeuSom: boolean
  erro: string | null
  terminando: boolean
  aoFicarOciosa: (() => void) | null
}

export function useDitadoAoVivo(o: {
  aoMudar: (texto: string) => void
  aoAcabar: (texto: string) => void
  aoErro: (mensagem: string) => void
}) {
  const [estado, setEstado] = useState<'parado' | 'ouvindo' | 'terminando'>('parado')
  const [decorrido, setDecorrido] = useState(0)
  const s = useRef<Sessao | null>(null)
  const cb = useRef(o)
  cb.current = o
  const relogio = useRef<ReturnType<typeof setInterval> | null>(null)

  const paraRelogio = () => {
    if (relogio.current) clearInterval(relogio.current)
    relogio.current = null
  }
  useSoltaMicrofoneAoSair(() => {
    if (relogio.current) clearInterval(relogio.current)
    s.current?.fecha()
    s.current = null
  })

  const mostra = (x: Sessao) => {
    if (s.current === x) cb.current.aoMudar(juntaDitos([...x.ditos, x.provisorio]))
  }

  const bombeia = (x: Sessao) => {
    if (x.emVoo || s.current !== x) return
    const t = x.fila.shift()
    if (t) {
      x.emVoo = true
      api
        .dita(x.ws, codificaWav(t.audio, TAXA_DITADO))
        .then((dito) => {
          x.ditos[t.i] = dito
          if (t.i >= x.proximo - 1 && !x.fila.length) x.provisorio = ''
        })
        .catch((e) => {
          x.ditos[t.i] = ''
          x.erro ??= (e as Error).message
        })
        .finally(() => {
          x.emVoo = false
          mostra(x)
          bombeia(x)
        })
      return
    }
    if (x.terminando) {
      x.aoFicarOciosa?.()
      return
    }
    const aberto = x.comProvisorio && Date.now() - x.provisorioEm > 900 ? x.fatiador.aberto() : null
    if (!aberto || aberto.length < TAXA_DITADO * 0.6 || aberto.length - x.provisorioDe < TAXA_DITADO * 0.4)
      return
    const de = x.proximo
    x.emVoo = true
    x.provisorioEm = Date.now()
    x.provisorioDe = aberto.length
    api
      .dita(x.ws, codificaWav(aberto, TAXA_DITADO))
      .then((dito) => {
        if (x.proximo === de) x.provisorio = dito
      })
      .catch(() => {})
      .finally(() => {
        x.emVoo = false
        mostra(x)
        bombeia(x)
      })
  }

  const recebe = (x: Sessao, cru: Float32Array, taxa: number) => {
    if (s.current !== x || x.terminando) return
    x.reamostrador ??= new Reamostrador(taxa)
    const som = x.reamostrador.empurra(cru)
    if (!x.recebeuSom && som.some((v) => v !== 0)) x.recebeuSom = true
    for (const audio of x.fatiador.empurra(som)) {
      x.fila.push({ i: x.proximo++, audio })
      x.provisorioDe = 0
    }
    bombeia(x)
  }

  const comeca = async (ws: string) => {
    if (s.current) return
    const { motivo, provisorio } = await preparaDitado(ws)
    if (motivo) return cb.current.aoErro(motivo)
    const x: Sessao = {
      ws,
      fecha: () => {},
      fatiador: new Fatiador(),
      reamostrador: null,
      fila: [],
      ditos: [],
      proximo: 0,
      provisorio: '',
      provisorioDe: 0,
      provisorioEm: 0,
      comProvisorio: provisorio,
      emVoo: false,
      inicio: Date.now(),
      recebeuSom: false,
      erro: null,
      terminando: false,
      aoFicarOciosa: null,
    }
    s.current = x
    try {
      x.fecha = await abreMicrofone((cru, taxa) => recebe(x, cru, taxa))
    } catch (e) {
      s.current = null
      return cb.current.aoErro((e as Error).message)
    }
    if (s.current !== x) return x.fecha()
    x.inicio = Date.now()
    setEstado('ouvindo')
    setDecorrido(0)
    relogio.current = setInterval(() => {
      const d = Date.now() - x.inicio
      setDecorrido(d)
      bombeia(x)
      if (d >= DICTATION_LIMIT_MS) void termina()
    }, 250)
  }

  const termina = async () => {
    const x = s.current
    if (!x || x.terminando) return
    x.terminando = true
    paraRelogio()
    x.fecha()
    setEstado('terminando')
    const ultimo = x.fatiador.fecha()
    if (ultimo) x.fila.push({ i: x.proximo++, audio: ultimo })
    await new Promise<void>((ok) => {
      x.aoFicarOciosa = ok
      bombeia(x)
    })
    if (s.current !== x) return
    s.current = null
    setEstado('parado')
    const texto = juntaDitos(x.ditos)
    if (texto) cb.current.aoAcabar(texto)
    if (x.erro) cb.current.aoErro(x.erro)
    else if (!texto) cb.current.aoErro(x.recebeuSom ? semFala() : semSom())
  }

  const cancela = () => {
    paraRelogio()
    s.current?.fecha()
    s.current = null
    setEstado('parado')
  }

  return { estado, decorrido, comeca, termina, cancela }
}
