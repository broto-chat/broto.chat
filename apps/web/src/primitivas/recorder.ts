import { translate } from '@broto/types'
import { useRef, useState } from 'react'
import { useDropMicrophoneOnExit } from '../ganchos/microphone'
import { microphoneMark } from './microphoneInUse'

export const VOICE_LIMIT_MS = 10 * 60_000

export function recordingType(support: (t: string) => boolean): string {
  for (const t of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'])
    if (support(t)) return t
  return ''
}

export const clock = (ms: number) => {
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function useRecorder() {
  const [recording, setRecording] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const rec = useRef<{
    mr: MediaRecorder
    pedacos: Blob[]
    inicio: number
    stream: MediaStream
    solta: () => void
  } | null>(null)
  const refClock = useRef<ReturnType<typeof setInterval> | null>(null)

  const clear = () => {
    if (refClock.current) clearInterval(refClock.current)
    refClock.current = null
    for (const t of rec.current?.stream.getTracks() ?? []) t.stop()
    rec.current?.solta()
    rec.current = null
    setRecording(false)
    setElapsed(0)
  }
  useDropMicrophoneOnExit(() => {
    if (refClock.current) clearInterval(refClock.current)
    for (const t of rec.current?.stream.getTracks() ?? []) t.stop()
    rec.current?.solta()
  })

  const start = async (limitMs = VOICE_LIMIT_MS) => {
    if (rec.current) return
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia)
      throw new Error(translate('meetings.record.noBrowserAudio'))
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => {
      throw new Error(translate('common.dictation.noMic'))
    })
    const type = recordingType((t) => MediaRecorder.isTypeSupported(t))
    const mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
    const pieces: Blob[] = []
    mr.ondataavailable = (e) => e.data.size && pieces.push(e.data)
    mr.start(250)
    rec.current = { mr, pedacos: pieces, inicio: Date.now(), stream, solta: microphoneMark() }
    setRecording(true)
    refClock.current = setInterval(() => {
      const d = Date.now() - (rec.current?.inicio ?? Date.now())
      setElapsed(d)
      if (d >= limitMs && rec.current?.mr.state === 'recording') rec.current.mr.stop()
    }, 200)
  }

  const target = (): Promise<{ audio: Blob; duracaoMs: number } | null> =>
    new Promise((ok) => {
      const r = rec.current
      if (!r) return ok(null)
      const end = () => {
        const durationMs = Date.now() - r.inicio
        const audio = new Blob(r.pedacos, { type: r.mr.mimeType || 'audio/webm' })
        clear()
        ok(audio.size ? { audio, duracaoMs: durationMs } : null)
      }
      if (r.mr.state === 'inactive') end()
      else {
        r.mr.onstop = end
        r.mr.stop()
      }
    })

  const cancel = () => {
    const r = rec.current
    if (r && r.mr.state !== 'inactive') {
      r.mr.onstop = null
      r.mr.stop()
    }
    clear()
  }

  return { gravando: recording, decorrido: elapsed, comeca: start, para: target, cancela: cancel }
}
