import type { ProgressRecord, TaskPlanItem } from '@broto/types'

export const CURATE_FROM = 25
export const CURATE_EVERY_MS = 24 * 60 * 60_000

export const CURATION_SYSTEM = [
  'You organize the memory of an AI agent. It is a numbered list of short memories.',
  'Merge memories that say the same thing or complete each other, into a single sentence that loses nothing.',
  'Remove a memory only when another, newer one (higher number) contradicts or replaces it.',
  'Never invent information. When in doubt, leave it as it is.',
  'Answer with JSON only, no text around it: {"juntar":[{"de":[1,4],"texto":"..."}],"remover":[3]}.',
  'Empty lists when there is nothing to do.',
].join(' ')

export interface Curation {
  juntar: { de: number[]; texto: string }[]
  remover: number[]
}

export function readCuration(response: string, total: number): Curation {
  const empty: Curation = { juntar: [], remover: [] }
  const json = response.match(/\{[\s\S]*\}/)?.[0]
  if (!json) return empty
  let raw: { juntar?: unknown; remover?: unknown }
  try {
    raw = JSON.parse(json)
  } catch {
    return empty
  }
  const valid = (n: unknown): n is number =>
    Number.isInteger(n) && (n as number) >= 1 && (n as number) <= total
  const used = new Set<number>()
  const merge: Curation['juntar'] = []
  for (const j of Array.isArray(raw.juntar) ? raw.juntar : []) {
    const ofOf = [...new Set((Array.isArray(j?.de) ? j.de : []).filter(valid))] as number[]
    const text = typeof j?.texto === 'string' ? j.texto.trim().slice(0, 500) : ''
    if (ofOf.length < 2 || !text || ofOf.some((n) => used.has(n))) continue
    for (const n of ofOf) used.add(n)
    merge.push({ de: ofOf, texto: text })
  }
  const remove = [...new Set((Array.isArray(raw.remover) ? raw.remover : []).filter(valid))].filter(
    (n) => !used.has(n as number),
  ) as number[]
  return { juntar: merge, remover: remove }
}

export const EVALUATOR_SYSTEM = [
  'You evaluate, with rigor and skepticism, the work of an AI agent on a long task.',
  'You see the request, the plan with what the agent says it checked on each item, the journal and the last answer.',
  'Distrust vague checks ("tested", "ok", "works") and items marked without proof that they were done.',
  'Approve only if each item has a concrete check and the final answer fulfills the request.',
  'Answer in one line: "APPROVED: short reason" or "REDO: item numbers separated by comma - what is missing".',
].join(' ')

export function evaluationRequest(d: {
  titulo: string
  descricao: string
  plano: TaskPlanItem[]
  progresso: ProgressRecord[]
  resposta: string
}) {
  return [
    `Task: ${d.titulo}`,
    d.descricao ? `Request: ${d.descricao.slice(0, 3000)}` : '',
    `Plan:\n${d.plano
      .map(
        (i) =>
          `${i.id}. ${i.texto} - ${i.feito ? `done; checked like this: ${i.verificacao || '(nothing said)'}` : 'open'}`,
      )
      .join('\n')}`,
    d.progresso.length
      ? `Journal:\n${d.progresso
          .slice(-8)
          .map((r) => `- ${r.texto}`)
          .join('\n')}`
      : '',
    `Agent's last answer:\n${d.resposta.slice(0, 4000)}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

export interface Evaluation {
  aprovado: boolean
  refazer: string[]
  motivo: string
}

export function readEvaluation(response: string, ids: string[]): Evaluation {
  const line =
    response
      .trim()
      .split('\n')
      .find((l) => /^(APPROVED|APROVADO|REDO|REFAZER)/i.test(l.trim())) ?? ''
  const m = line.trim().match(/^(APPROVED|APROVADO|REDO|REFAZER)\s*:?\s*(.*)$/i)
  if (!m)
    return { aprovado: true, refazer: [], motivo: 'the evaluator did not answer in the expected format' }
  if (['APPROVED', 'APROVADO'].includes(m[1]?.toUpperCase() ?? ''))
    return { aprovado: true, refazer: [], motivo: (m[2] ?? '').trim() }
  const rest = m[2] ?? ''
  const [numbers, ...because] = rest.split(/\s+[—-]\s+/)
  const redo = [...new Set((numbers ?? '').match(/\d+/g) ?? [])].filter((n) => ids.includes(n))
  if (!redo.length) return { aprovado: true, refazer: [], motivo: `evaluator in doubt: ${rest.trim()}` }
  return { aprovado: false, refazer: redo, motivo: because.join(' — ').trim() || rest.trim() }
}
