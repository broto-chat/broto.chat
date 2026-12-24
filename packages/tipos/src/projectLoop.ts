import { type ConfidenceLevel, LEVEL_NAMES, type ProjectContract, READINESS, readiness } from './contract'
import { translate } from './i18n'

export const LOOP_WEEKS = 8
const WEEK_MS = 7 * 86_400_000
const THIRTY_DAYS_MS = 30 * 86_400_000

export interface LoopCommit {
  em: number
  titulo: string
}

export interface LoopWeek {
  inicio: number
  entregas: number
  reversoes: number
}

export interface ProjectLoop {
  repositorio: string
  principal: string
  temContrato: boolean
  nivel: ConfidenceLevel
  nomeDoNivel: string
  portoes: number
  regras: number
  semanas: LoopWeek[]
  entregas: number
  reversoes: number
  verificacoes: { feitas: number; passaram: number }
  podeJuntar: boolean
  falta: string[]
  proximoPasso: string
  lidoEm: number
}

export type LoopResponse = { ok: true; laco: ProjectLoop } | { ok: false; motivo: string }

export const isRevert = (title: string) => /^Revert\b|^reverte?\b/i.test(title.trim())

export interface LoopData {
  repositorio: string
  principal: string
  contrato: ProjectContract | null
  commits: LoopCommit[]
  verificacoes: boolean[]
  agora: number
}

function nextStepOf(d: LoopData, deliveries: number, miss: string[], level: ConfidenceLevel) {
  if (!d.contrato) return translate('loop.next.noContract')
  if (!d.contrato.portoes.length) return translate('loop.next.noGates')
  if (!d.contrato.regras.length) return translate('loop.next.noRules')
  if (d.verificacoes.length < READINESS.minVerificacoes) return translate('loop.next.fewChecks')
  if (deliveries < READINESS.minEntregas) return translate('loop.next.fewDeliveries')
  if (miss.length) return level >= 2 ? translate('loop.next.missingHigh') : translate('loop.next.missingLow')
  if (level < 2) return translate('loop.next.provenRaise')
  return translate('loop.next.proven')
}

export function buildLoop(d: LoopData): ProjectLoop {
  const end = d.agora
  const weeks: LoopWeek[] = Array.from({ length: LOOP_WEEKS }, (_, i) => ({
    inicio: end - (LOOP_WEEKS - i) * WEEK_MS,
    entregas: 0,
    reversoes: 0,
  }))
  let deliveries = 0
  let reverts = 0
  for (const c of d.commits) {
    const age = end - c.em
    if (age < 0) continue
    const rollback = isRevert(c.titulo)
    if (age <= THIRTY_DAYS_MS) {
      deliveries++
      if (rollback) reverts++
    }
    const i = LOOP_WEEKS - 1 - Math.floor(age / WEEK_MS)
    const s = weeks[i]
    if (!s) continue
    s.entregas++
    if (rollback) s.reversoes++
  }
  const level = d.contrato?.confianca?.nivel ?? 0
  const r = d.contrato
    ? readiness(
        Math.max(level, 2) as ConfidenceLevel,
        d.contrato,
        { entregas: deliveries, reversoes: reverts, verificacoes: d.verificacoes },
        true,
      )
    : { pode: false, motivos: [translate('loop.noContractOnMain')] }
  return {
    repositorio: d.repositorio,
    principal: d.principal,
    temContrato: !!d.contrato,
    nivel: level,
    nomeDoNivel: LEVEL_NAMES[level],
    portoes: d.contrato?.portoes.length ?? 0,
    regras: d.contrato?.regras.length ?? 0,
    semanas: weeks,
    entregas: deliveries,
    reversoes: reverts,
    verificacoes: { feitas: d.verificacoes.length, passaram: d.verificacoes.filter(Boolean).length },
    podeJuntar: r.pode && level >= 2,
    falta: r.motivos,
    proximoPasso: nextStepOf(d, deliveries, r.motivos, level),
    lidoEm: d.agora,
  }
}
