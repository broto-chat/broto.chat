import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { currentLocale, tr } from '../i18n'

export type SoundState = 'ouvindo' | 'religando' | 'sem-permissao' | 'indisponivel'

export type SoundLine =
  | { tipo: 'estado'; estado: SoundState; fone: boolean; motivo?: string }
  | { tipo: 'audio'; ms: number; pcm: Buffer }

const STATES: SoundState[] = ['ouvindo', 'religando', 'sem-permissao', 'indisponivel']

export function readSoundLine(line: string): SoundLine | null {
  let o: unknown
  try {
    o = JSON.parse(line)
  } catch {
    return null
  }
  if (typeof o !== 'object' || o === null) return null
  const x = o as Record<string, unknown>
  if (x.tipo === 'estado' && STATES.includes(x.estado as SoundState))
    return {
      tipo: 'estado',
      estado: x.estado as SoundState,
      fone: x.fone === true,
      ...(typeof x.motivo === 'string' ? { motivo: x.motivo.slice(0, 200) } : {}),
    }
  if (x.tipo === 'audio' && typeof x.ms === 'number' && Number.isFinite(x.ms) && typeof x.pcm === 'string') {
    const pcm = Buffer.from(x.pcm, 'base64')
    if (pcm.length % 2 !== 0 || pcm.length > 64_000) return null
    return { tipo: 'audio', ms: Math.max(0, Math.round(x.ms)), pcm }
  }
  return null
}

export interface SoundOptions {
  liga: () => ChildProcessWithoutNullStreams | null
  aoEstado: (e: Extract<SoundLine, { tipo: 'estado' }>) => void
  aoAudio: (ms: number, pcm: Buffer) => void
}

export class SystemSound {
  private proc: ChildProcessWithoutNullStreams | null = null
  private sobra = ''

  constructor(private readonly o: SoundOptions) {}

  get ligado() {
    return this.proc !== null
  }

  start(): boolean {
    if (this.proc) return true
    const p = this.o.liga()
    if (!p) return false
    this.proc = p
    this.sobra = ''
    p.stdout.setEncoding('utf8')
    p.stdout.on('data', (piece: string) => {
      this.sobra += piece
      if (this.sobra.length > 1_000_000 && !this.sobra.includes('\n')) this.sobra = ''
      let i = this.sobra.indexOf('\n')
      while (i >= 0) {
        const line = this.sobra.slice(0, i)
        this.sobra = this.sobra.slice(i + 1)
        const l = readSoundLine(line)
        if (l?.tipo === 'estado') this.o.aoEstado(l)
        else if (l?.tipo === 'audio') this.o.aoAudio(l.ms, l.pcm)
        i = this.sobra.indexOf('\n')
      }
    })
    p.stderr.resume()
    p.on('exit', () => {
      if (this.proc !== p) return
      this.proc = null
      this.o.aoEstado({
        tipo: 'estado',
        estado: 'indisponivel',
        fone: false,
        motivo: tr('notch.soundClosed'),
      })
    })
    p.on('error', () => {})
    p.stdin.on('error', () => {})
    p.stdin.write(`${JSON.stringify({ tipo: 'comeca', idioma: currentLocale() })}\n`)
    return true
  }

  target() {
    const p = this.proc
    if (!p) return
    this.proc = null
    try {
      p.stdin.write('{"tipo":"encerra"}\n')
      p.stdin.end()
    } catch {}
    const t = setTimeout(() => p.kill(), 2000)
    p.once('exit', () => clearTimeout(t))
  }
}
