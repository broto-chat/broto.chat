export type SituacaoMaquina = 'ligada' | 'dormindo' | 'fora'

export const SILENCIO_MS = 90_000
export const DORMINDO_ATE_MS = 30 * 60_000

export interface SinaisDaMaquina {
  conectada: boolean
  vistaEm: number | null
  saiuSemAviso: boolean
}

export function situacaoDaMaquina(s: SinaisDaMaquina, agora: number): SituacaoMaquina {
  const calada = s.vistaEm === null ? Number.POSITIVE_INFINITY : agora - s.vistaEm
  if (s.conectada) return calada > SILENCIO_MS ? 'dormindo' : 'ligada'
  if (s.saiuSemAviso && calada <= DORMINDO_ATE_MS) return 'dormindo'
  return 'fora'
}

export function caiuSemAviso(codigo: number | undefined): boolean {
  return codigo === 1006 || codigo === 1011 || codigo === undefined
}

const tempo = (ms: number) => {
  const s = Math.max(1, Math.round(ms / 1000))
  if (s < 60) return s === 1 ? '1 second' : `${s} seconds`
  const m = Math.round(s / 60)
  return m === 1 ? '1 minute' : `${m} minutes`
}

function quando(em: number, agora: number, fuso: string): string {
  const hora = new Intl.DateTimeFormat('en-GB', {
    timeZone: fuso,
    hour: '2-digit',
    minute: '2-digit',
  }).format(em)
  const dia = (t: number) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: fuso, day: '2-digit', month: '2-digit' }).format(t)
  return dia(em) === dia(agora) ? hora : `${dia(em)} at ${hora}`
}

export function motivoMaquinaFora(d: {
  situacao: SituacaoMaquina
  vistaEm: number | null
  esperouMs: number
  agora: number
  fuso: string
}): string {
  const tentei = `I tried for ${tempo(d.esperouMs)}.`
  if (d.vistaEm === null) return `The agent's computer has never connected yet. ${tentei}`
  const desde = quando(d.vistaEm, d.agora, d.fuso)
  if (d.situacao === 'dormindo')
    return `The agent's computer seems to be asleep since ${desde}. I waited ${tempo(d.esperouMs)} and it did not wake up.`
  return `The agent's computer has been offline since ${desde}. ${tentei}`
}
