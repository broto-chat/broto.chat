import {
  type BrotoEvent,
  englishText,
  type HousekeepingFinding,
  readableSpace,
  type Task,
} from '@broto/tipos'

const DAY = 24 * 60 * 60_000

export const SUMMARY_EVERY_MS = 7 * DAY
export const CANDIDATE_SINCE_MS = 30 * DAY
export const MAX_CANDIDATES = 30

export const REPLACED_SYSTEM = [
  'You check whether a stalled task of a team was replaced by another task on the same board.',
  'Replaced means another task does the same work, or the work changed course and continued in it.',
  'Similar subject is not enough. When in doubt, answer that it was not replaced.',
  'Answer with JSON only, no text around it: {"substituidaPor": 14, "porque": "short sentence"} or {"substituidaPor": null, "porque": ""}.',
].join(' ')

type SummarizedTask = Pick<
  Task,
  'numero' | 'titulo' | 'descricao' | 'estado' | 'arquivada' | 'criadoEm' | 'atualizadoEm'
>

export function candidatesForReplacement(
  stop: Pick<Task, 'id' | 'criadoEm'>,
  tasks: (SummarizedTask & { id: string })[],
  now: number,
) {
  return tasks
    .filter(
      (t) =>
        t.id !== stop.id && t.criadoEm >= stop.criadoEm - DAY && now - t.atualizadoEm <= CANDIDATE_SINCE_MS,
    )
    .sort((x, y) => y.atualizadoEm - x.atualizadoEm)
    .slice(0, MAX_CANDIDATES)
}

const taskLine = (t: SummarizedTask) =>
  `#${t.numero} [${t.arquivada ? 'archived' : t.estado}] ${t.titulo.slice(0, 120)}${
    t.descricao.trim() ? `: ${t.descricao.trim().replace(/\s+/g, ' ').slice(0, 200)}` : ''
  }`

export function judgmentRequest(stop: SummarizedTask & Pick<Task, 'progresso'>, candidate: SummarizedTask[]) {
  const last = stop.progresso.at(-1)?.texto
  const aboutAStop = [`Stalled task: ${taskLine(stop)}`]
  if (last) aboutAStop.push(`Last journal entry: ${last.slice(0, 300)}`)
  return [...aboutAStop, '', 'Other tasks on the board, created after it:', ...candidate.map(taskLine)].join(
    '\n',
  )
}

export interface WeekHousekeepingJudgment {
  substituidaPor: number
  porque: string
}

export function readJudgment(response: string, numbers: number[]): WeekHousekeepingJudgment | null {
  const json = response.match(/\{[\s\S]*\}/)?.[0]
  if (!json) return null
  try {
    const raw = JSON.parse(json) as { substituidaPor?: unknown; porque?: unknown }
    const n = raw.substituidaPor
    if (typeof n !== 'number' || !numbers.includes(n)) return null
    const because = typeof raw.porque === 'string' ? raw.porque.trim().replace(/\s+/g, ' ').slice(0, 200) : ''
    return { substituidaPor: n, porque: because }
  } catch {
    return null
  }
}

const list = (v: unknown) => (Array.isArray(v) ? v.length : 0)

export function weekSummary(
  events: Pick<BrotoEvent, 'tipo' | 'dados'>[],
  open: Pick<HousekeepingFinding, 'estado'>[],
) {
  let copies = 0
  let branches = 0
  let clones = 0
  let kbClones = 0
  let folders = 0
  const decisions = { continue: 0, discontinue: 0, later: 0 }
  for (const e of events) {
    const d = (e.dados ?? {}) as Record<string, unknown>
    if (e.tipo === 'zeladoria.limpeza') {
      copies += list(d.removidas) + list(d.guardadas)
      branches += list(d.ramos)
      const cs = Array.isArray(d.clones) ? (d.clones as { kb?: unknown }[]) : []
      clones += cs.length
      kbClones += cs.reduce((t, c) => t + (typeof c.kb === 'number' ? c.kb : 0), 0)
    }
    if (e.tipo === 'zeladoria.pasta_apagada') folders += list(d.agentes)
    const decision = typeof d.decisao === 'string' ? englishText('housekeeping.decision', d.decisao) : ''
    if (e.tipo === 'zeladoria.decisao' && decision in decisions)
      decisions[decision as keyof typeof decisions]++
  }
  const cleared = [
    copies ? `${copies} work copy(ies)` : '',
    branches ? `${branches} branch(es) already on the remote` : '',
    clones ? `${clones} unused clone(s) (${readableSpace(kbClones)})` : '',
    folders ? `the folder of ${folders} archived agent(s)` : '',
  ].filter(Boolean)
  const decided = [
    decisions.continue ? `${decisions.continue} to continue` : '',
    decisions.discontinue ? `${decisions.discontinue} discontinued` : '',
    decisions.later ? `${decisions.later} for later` : '',
  ].filter(Boolean)
  const waiting = open.filter((a) => a.estado === 'asked' || a.estado === 'open').length
  const withAgents = open.filter((a) => a.estado === 'nudged').length
  if (!cleared.length && !decided.length && !waiting && !withAgents) return null
  return [
    'The organization week:',
    cleared.length ? `- Cleaned on my own: ${cleared.join(', ')}.` : '- Nothing needed cleaning.',
    decided.length ? `- Team decisions: ${decided.join(', ')}.` : '',
    waiting || withAgents
      ? `- Open: ${waiting} waiting for a decision, ${withAgents} with the agents.`
      : '- Nothing open.',
    'The details are in Work › Organization.',
  ]
    .filter(Boolean)
    .join('\n')
}
