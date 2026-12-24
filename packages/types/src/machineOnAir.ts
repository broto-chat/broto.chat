export type MachineSituation = 'ligada' | 'dormindo' | 'fora'

export const SILENCE_MS = 90_000
export const SLEEPING_UNTIL_MS = 30 * 60_000

export interface MachineSignals {
  conectada: boolean
  vistaEm: number | null
  saiuSemAviso: boolean
}

export function machineSituation(s: MachineSignals, now: number): MachineSituation {
  const quiet = s.vistaEm === null ? Number.POSITIVE_INFINITY : now - s.vistaEm
  if (s.conectada) return quiet > SILENCE_MS ? 'dormindo' : 'ligada'
  if (s.saiuSemAviso && quiet <= SLEEPING_UNTIL_MS) return 'dormindo'
  return 'fora'
}

export function fellWithoutNotice(code: number | undefined): boolean {
  return code === 1006 || code === 1011 || code === undefined
}

const time = (ms: number) => {
  const s = Math.max(1, Math.round(ms / 1000))
  if (s < 60) return s === 1 ? '1 second' : `${s} seconds`
  const m = Math.round(s / 60)
  return m === 1 ? '1 minute' : `${m} minutes`
}

function when(inIn: number, now: number, timezone: string): string {
  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(inIn)
  const day = (t: number) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: timezone, day: '2-digit', month: '2-digit' }).format(t)
  return day(inIn) === day(now) ? hour : `${day(inIn)} at ${hour}`
}

export function outsideMachineReason(d: {
  situacao: MachineSituation
  vistaEm: number | null
  esperouMs: number
  agora: number
  fuso: string
}): string {
  const tried = `I tried for ${time(d.esperouMs)}.`
  if (d.vistaEm === null) return `The agent's computer has never connected yet. ${tried}`
  const since = when(d.vistaEm, d.agora, d.fuso)
  if (d.situacao === 'dormindo')
    return `The agent's computer seems to be asleep since ${since}. I waited ${time(d.esperouMs)} and it did not wake up.`
  return `The agent's computer has been offline since ${since}. ${tried}`
}
