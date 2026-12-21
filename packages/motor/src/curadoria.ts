import type { ItemPlano, RegistroProgresso } from '@broto/tipos'

export const CURAR_A_PARTIR = 25
export const CURAR_A_CADA_MS = 24 * 60 * 60_000

export const SISTEMA_CURADORIA = [
  'You organize the memory of an AI agent. It is a numbered list of short memories.',
  'Merge memories that say the same thing or complete each other, into a single sentence that loses nothing.',
  'Remove a memory only when another, newer one (higher number) contradicts or replaces it.',
  'Never invent information. When in doubt, leave it as it is.',
  'Answer with JSON only, no text around it: {"juntar":[{"de":[1,4],"texto":"..."}],"remover":[3]}.',
  'Empty lists when there is nothing to do.',
].join(' ')

export interface Curadoria {
  juntar: { de: number[]; texto: string }[]
  remover: number[]
}

export function leCuradoria(resposta: string, total: number): Curadoria {
  const vazio: Curadoria = { juntar: [], remover: [] }
  const json = resposta.match(/\{[\s\S]*\}/)?.[0]
  if (!json) return vazio
  let bruto: { juntar?: unknown; remover?: unknown }
  try {
    bruto = JSON.parse(json)
  } catch {
    return vazio
  }
  const valido = (n: unknown): n is number =>
    Number.isInteger(n) && (n as number) >= 1 && (n as number) <= total
  const usados = new Set<number>()
  const juntar: Curadoria['juntar'] = []
  for (const j of Array.isArray(bruto.juntar) ? bruto.juntar : []) {
    const de = [...new Set((Array.isArray(j?.de) ? j.de : []).filter(valido))] as number[]
    const texto = typeof j?.texto === 'string' ? j.texto.trim().slice(0, 500) : ''
    if (de.length < 2 || !texto || de.some((n) => usados.has(n))) continue
    for (const n of de) usados.add(n)
    juntar.push({ de, texto })
  }
  const remover = [...new Set((Array.isArray(bruto.remover) ? bruto.remover : []).filter(valido))].filter(
    (n) => !usados.has(n as number),
  ) as number[]
  return { juntar, remover }
}

export const SISTEMA_AVALIADOR = [
  'You evaluate, with rigor and skepticism, the work of an AI agent on a long task.',
  'You see the request, the plan with what the agent says it checked on each item, the journal and the last answer.',
  'Distrust vague checks ("tested", "ok", "works") and items marked without proof that they were done.',
  'Approve only if each item has a concrete check and the final answer fulfills the request.',
  'Answer in one line: "APPROVED: short reason" or "REDO: item numbers separated by comma - what is missing".',
].join(' ')

export function pedidoAvaliacao(d: {
  titulo: string
  descricao: string
  plano: ItemPlano[]
  progresso: RegistroProgresso[]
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

export interface Avaliacao {
  aprovado: boolean
  refazer: string[]
  motivo: string
}

export function leAvaliacao(resposta: string, ids: string[]): Avaliacao {
  const linha =
    resposta
      .trim()
      .split('\n')
      .find((l) => /^(APPROVED|APROVADO|REDO|REFAZER)/i.test(l.trim())) ?? ''
  const m = linha.trim().match(/^(APPROVED|APROVADO|REDO|REFAZER)\s*:?\s*(.*)$/i)
  if (!m)
    return { aprovado: true, refazer: [], motivo: 'the evaluator did not answer in the expected format' }
  if (['APPROVED', 'APROVADO'].includes(m[1]?.toUpperCase() ?? ''))
    return { aprovado: true, refazer: [], motivo: (m[2] ?? '').trim() }
  const resto = m[2] ?? ''
  const [numeros, ...porque] = resto.split(/\s+[—-]\s+/)
  const refazer = [...new Set((numeros ?? '').match(/\d+/g) ?? [])].filter((n) => ids.includes(n))
  if (!refazer.length) return { aprovado: true, refazer: [], motivo: `evaluator in doubt: ${resto.trim()}` }
  return { aprovado: false, refazer, motivo: porque.join(' — ').trim() || resto.trim() }
}
