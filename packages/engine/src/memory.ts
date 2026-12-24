export interface ConversationLine {
  id: string
  em: number
  autor: string
  texto: string
}

export const TURN_MINIMUM = 6
export const FOLD_FROM = 20
export const WINDOW = 20

const BY_MESSAGE = 1500

export function window(lines: ConversationLine[], charactersBudget = 12_000, max = 40) {
  const output: ConversationLine[] = []
  let used = 0
  for (let i = lines.length - 1; i >= 0 && output.length < max; i--) {
    const l = lines[i] as ConversationLine
    const cost = Math.min(l.texto.length, BY_MESSAGE) + l.autor.length + 4
    if (output.length >= TURN_MINIMUM && used + cost > charactersBudget) break
    used += cost
    output.unshift(l)
  }
  return { recentes: output, deFora: lines.length - output.length }
}

export function afterOf(lines: ConversationLine[], summary: { ateId: string; ateEm: number } | null) {
  if (!summary) return lines
  const i = lines.findIndex((l) => l.id === summary.ateId)
  return i >= 0 ? lines.slice(i + 1) : lines.filter((l) => l.em > summary.ateEm)
}

export const format = (l: ConversationLine) =>
  `${l.autor}: ${l.texto.length > BY_MESSAGE ? `${l.texto.slice(0, BY_MESSAGE)}…` : l.texto}`

const IMPORT =
  /\b(decid|combinad|ficou|vamos|fechad|aprovad|prazo|at[ée] (dia|amanh|segunda|sexta)|não pode|nunca|sempre|importante|valor|R\$|US\$|\d{1,2}\/\d{1,2})/i

export function extractiveSummary(previous: string, lines: ConversationLine[], max = 4000) {
  const fresh = lines.map((l) => {
    const limit = IMPORT.test(l.texto) ? 320 : 140
    const t = l.texto.replace(/\s+/g, ' ').trim()
    return `- ${l.autor}: ${t.length > limit ? `${t.slice(0, limit)}…` : t}`
  })
  const everything = [previous.trim(), ...fresh].filter(Boolean).join('\n')
  return everything.length > max ? `…${everything.slice(everything.length - max)}` : everything
}

export const SUMMARY_SYSTEM = [
  'You summarize a work conversation for an agent that will continue it.',
  'Merge the previous summary with the new messages into a single text, in the language of the conversation, in up to 400 words.',
  'Keep: decisions and who made them, open requests, deadlines, amounts, names, stated preferences and what was already delivered.',
  'Cut: greetings, repetitions and conversation without consequence. Do not invent anything.',
].join('\n')

export const summaryRequest = (previous: string, lines: ConversationLine[]) =>
  `${previous ? `Previous summary:\n${previous}\n\n` : ''}New messages:\n${lines.map(format).join('\n')}`
