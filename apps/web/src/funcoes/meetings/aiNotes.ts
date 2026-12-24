import type { MeetingSnippet } from '@broto/types'

export type Origin = 'pessoa' | 'ia'

export type NoteBlock =
  | { tipo: 'titulo'; texto: string; linha: number }
  | {
      tipo: 'item' | 'paragrafo'
      linha: number
      texto: string
      nivel: number
      tarefa: boolean | null
      origem: Origin
      fonte: MeetingSnippet | null
      citada: boolean
    }

const EMPTY = new Set(
  'que para com uma por dos das nos nas pelo pela mas foi ser sao tem vai como mais isso esse essa este esta ate sobre entre quando onde ele ela eles elas voce nao sim ja so bem tambem ficou fica'.split(
    ' ',
  ),
)

export const thatWordsCount = (t: string) =>
  new Set(
    t
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length > 2 && !EMPTY.has(p)),
  )

const common = (a: Set<string>, b: Set<string>) => {
  let n = 0
  for (const p of a) if (b.has(p)) n++
  return n
}

export function noteBlocks(summary: string, notes: string, snippets: MeetingSnippet[]): NoteBlock[] {
  const noted = notes
    .split('\n')
    .map((l) => thatWordsCount(l))
    .filter((p) => p.size >= 1)
  const utterances = snippets.map((t) => ({ t, p: thatWordsCount(t.texto) }))
  const blocks: NoteBlock[] = []
  for (const [n, line] of summary.replace(/\r/g, '').split('\n').entries()) {
    if (!line.trim()) continue
    const title = line.match(/^\s*#{1,6}\s+(.+)$/)
    if (title?.[1]) {
      blocks.push({ tipo: 'titulo', texto: title[1].trim(), linha: n })
      continue
    }
    const item = line.match(/^(\s*)[-*•]\s+(?:\[( |x|X)\]\s+)?(.*)$/)
    let text = (item ? (item[3] ?? '') : line).trim()
    const mark = text.match(/\s*\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]\s*$/)
    let cited: number | null = null
    if (mark) {
      const [h, m, s] = mark[3] ? [mark[1], mark[2], mark[3]] : ['0', mark[1], mark[2]]
      cited = (Number(h) * 3600 + Number(m) * 60 + Number(s)) * 1000
      text = text.slice(0, mark.index).trim()
    }
    if (!text) continue
    const p = thatWordsCount(text)
    const ofPerson = noted.some((n) => {
      const c = common(n, p)
      return c / n.size >= 0.6 && c / Math.max(1, p.size) >= 0.25
    })
    let source: MeetingSnippet | null = cited === null ? null : momentSpeech(snippets, cited)
    let best = source ? 1 : 0
    for (const f of source ? [] : utterances) {
      const c = common(p, f.p)
      const note = c / Math.max(1, p.size)
      if (c >= 2 && note >= 0.3 && note > best) {
        best = note
        source = f.t
      }
    }
    blocks.push({
      tipo: item ? 'item' : 'paragrafo',
      linha: n,
      texto: text,
      nivel: item ? Math.floor((item[1]?.replace(/\t/g, '  ').length ?? 0) / 2) : 0,
      tarefa: item?.[2] === undefined ? null : item[2].toLowerCase() === 'x',
      origem: ofPerson ? 'pessoa' : 'ia',
      fonte: source,
      citada: Boolean(source && cited !== null),
    })
  }
  return blocks
}

export function momentSpeech(snippets: MeetingSnippet[], ms: number): MeetingSnippet | null {
  const inside = snippets.find((t) => t.inicioMs - 1000 <= ms && ms <= t.fimMs + 1000)
  if (inside) return inside
  let best: MeetingSnippet | null = null
  for (const t of snippets)
    if (
      Math.abs(t.inicioMs - ms) <= 30_000 &&
      (!best || Math.abs(t.inicioMs - ms) < Math.abs(best.inicioMs - ms))
    )
      best = t
  return best
}
