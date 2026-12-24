import {
  MEETING_MODELS,
  type Meeting,
  type MeetingModel,
  type MeetingSnippet,
  type WorkspaceLanguage,
} from '@broto/types'
import { stripEcho } from './meetingTranscript'

const LINGUA: Record<WorkspaceLanguage, string> = {
  en: 'English',
  'pt-BR': 'Brazilian Portuguese',
  es: 'Spanish',
}

export const timeMark = (ms: number) => {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0')
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export const defaultTitle = (start: number, timezone?: string) =>
  `Meeting on ${new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    ...(timezone ? { timeZone: timezone } : {}),
  }).format(start)}`

export const cruzam = (a: Pick<MeetingSnippet, 'inicioMs' | 'fimMs'>, b: typeof a, slackMs = 1500) =>
  !(a.fimMs + slackMs < b.inicioMs || b.fimMs + slackMs < a.inicioMs)

export function isEcho(
  microphone: Pick<MeetingSnippet, 'inicioMs' | 'fimMs' | 'texto'>,
  system: typeof microphone,
) {
  return cruzam(microphone, system) && stripEcho(microphone.texto, system.texto) === null
}

export function textTranscript(snippets: MeetingSnippet[], name: string): string {
  const lines: string[] = []
  let last: { quem: string; texto: string[]; em: number } | null = null
  const close = () => {
    if (last) lines.push(`[${timeMark(last.em)}] ${last.quem}: ${last.texto.join(' ')}`)
  }
  for (const t of [...snippets].sort((a, b) => a.inicioMs - b.inicioMs)) {
    const who = t.quem === 'eu' ? name : 'Others'
    if (last && last.quem === who) last.texto.push(t.texto.trim())
    else {
      close()
      last = { quem: who, texto: [t.texto.trim()], em: t.inicioMs }
    }
  }
  close()
  return lines.join('\n')
}

export function summarySystem(model: MeetingModel = 'general', language: WorkspaceLanguage = 'en'): string {
  const m =
    MEETING_MODELS.find((x) => x.id === model) ?? (MEETING_MODELS[0] as (typeof MEETING_MODELS)[number])
  return `You write the final notes of a meeting, in ${LINGUA[language]}, from the notes the person took and the transcript.

Rules:
- The person's notes are the skeleton: keep what they wrote, in their own words whenever possible, completing it with what the transcript shows. What they wrote matters more than the rest.
- When "Notes from before the meeting" come (agenda, earlier summary), the focus is what changed: what the person wrote during the meeting and what was said. The agenda does not become a note by itself.
- Each "### " the person wrote is a subject that stays, with that name, even if little was said. What they put in **bold** is important: do not drop it.
- The "Correct names" (the team, customers, products) are spelled correctly: use them as written, and fix in the notes whatever the transcript heard as something similar.
- In the transcript, "Others" is the sound of the call: it can be more than one person. When the participants are known and you can tell who spoke from the context, use the name; when in doubt, do not make it up.
- Be faithful: nothing that is not in the notes or in the transcript. Numbers, dates and names exactly as they were said.
- Write in markdown, short and direct: bullets with "- " and, for details, "  - " underneath.
- Start with an opening line with the subject of the meeting (no title before it). Then, in this order: ${m.secoes}.
- A section with no content does not appear.
- Next steps always as "- [ ] Owner: action (deadline, if said)"; with no clear owner, just the action.
- End each topic that came from the transcript with the moment it was said, in brackets, like [12:30] (the one on the transcript line; only one per topic). A topic that came only from the person's notes does not get one.
- Do not repeat the transcript, do not write a conclusion or a goodbye.
- On the last line, write "Title: " and a short title (up to 6 words) for the meeting.`
}

export const questionSystem = (language: WorkspaceLanguage = 'en') =>
  `You answer questions about meetings, in ${LINGUA[language]}, using only what is in the notes, summaries and transcripts that come along.

Rules:
- Short and direct, in markdown. Bullets when the answer is a list.
- When it helps to check, say which meeting it came from and, if it came from the transcript, the moment in brackets, like [12:30].
- If the answer is not in the material, say it does not appear in the meetings. Do not make it up.
- Requests for text (a follow-up email, a message to the team, a plan) come ready to copy, with no comment before or after.`

export function meetingMaterial(r: Meeting, snippets: MeetingSnippet[], name: string): string {
  return [summaryRequest(r, snippets, name), '', '## Summary', r.resumo?.trim() || '(no summary)'].join('\n')
}

export function severalMaterial(rs: Meeting[]): string {
  return rs
    .map((r) =>
      [
        `# ${r.titulo} (${new Date(r.inicio).toISOString().slice(0, 10)})`,
        r.resumo?.trim() || r.notas.trim() || '(no summary or notes)',
      ].join('\n'),
    )
    .join('\n\n')
    .slice(0, 60_000)
}

export function questionRequest(
  material: string,
  history: { pergunta: string; resposta: string }[],
  question: string,
) {
  const before = history
    .slice(-4)
    .map(
      (h) => `Question: ${h.pergunta}
Answer: ${h.resposta}`,
    )
    .join('\n\n')
  return [
    material,
    ...(before ? ['', '## Previous questions', before] : []),
    '',
    '## Question',
    question,
  ].join('\n')
}

export function summaryRequest(
  r: Meeting,
  snippets: MeetingSnippet[],
  name: string,
  dictionary: string[] = [],
): string {
  const parts = [`Meeting: ${r.titulo}`, `Recorded by: ${name}`]
  if (dictionary.length) parts.push(`Correct names: ${dictionary.slice(0, 100).join(', ')}`)
  if (r.evento?.participantes.length)
    parts.push(
      `Invited participants: ${r.evento.participantes.map((p) => (p.nome ? `${p.nome} <${p.email}>` : p.email)).join(', ')}`,
    )
  if (r.fim) parts.push(`Duration: ${timeMark(r.fim - r.inicio)}`)
  const before = r.notasInicio?.trim() ?? ''
  if (before) parts.push('', '## Notes from before the meeting', before)
  const durante = before && r.notas.startsWith(before) ? r.notas.slice(before.length).trim() : r.notas.trim()
  parts.push(
    '',
    before ? '## Notes from the person during the meeting' : '## Notes from the person',
    durante || '(none)',
  )
  parts.push('', '## Transcript', textTranscript(snippets, name) || '(empty)')
  return parts.join('\n')
}

export function splitTitle(text: string): { resumo: string; titulo: string | null } {
  const lines = text.trim().split('\n')
  const lastOne = lines[lines.length - 1]?.trim() ?? ''
  const m = lastOne.match(/^\**(?:t[íi]tulo|title)\**:\**\s*\**(.+?)\**$/i)
  if (!m?.[1]) return { resumo: text.trim(), titulo: null }
  return {
    resumo: lines.slice(0, -1).join('\n').trim(),
    titulo:
      m[1]
        .replace(/^["“]|["”]$/g, '')
        .trim()
        .slice(0, 120) || null,
  }
}

export function summaryWithoutAi(r: Meeting, snippets: MeetingSnippet[], name: string): string {
  const parts: string[] = []
  if (r.notas.trim()) parts.push('### Your notes', r.notas.trim())
  const utterances = textTranscript(snippets, name).split('\n').filter(Boolean)
  if (utterances.length)
    parts.push(
      '### What was said',
      ...utterances.slice(0, 8).map((l) => `- ${l.replace(/^\[[\d:]+\] /, '')}`),
      ...(utterances.length > 8 ? [`- and ${utterances.length - 8} more lines in the transcript`] : []),
    )
  parts.push(
    '',
    '_Summary without AI: connect a provider in Settings › AI and usage for the decisions and next steps._',
  )
  return parts.join('\n')
}

const END_MARK = /\s*\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*$/

export function extractActions(
  summary: string,
): { texto: string; dono: string | null; prazo: string | null; feita: boolean }[] {
  const actions: { texto: string; dono: string | null; prazo: string | null; feita: boolean }[] = []
  for (const line of summary.split('\n')) {
    const m = line.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.+)$/)
    if (!m?.[2]) continue
    let body = m[2].replace(END_MARK, '').replace(/\*\*/g, '').trim()
    let deadline: string | null = null
    const p = body.match(/\s*\(([^()]{1,60})\)\s*$/)
    if (p?.[1]) {
      deadline = p[1].trim()
      body = body.slice(0, p.index).trim()
    }
    let owner: string | null = null
    const d = body.match(/^([^:]{1,40}):\s+(.+)$/)
    if (d?.[1] && d[2]) {
      owner = d[1].trim()
      body = d[2].trim()
    }
    if (body) actions.push({ texto: body, dono: owner, prazo: deadline, feita: m[1] !== ' ' })
  }
  return actions
}

export function summaryActionMark(summary: string, text: string, checked: boolean): string {
  let doneItem = false
  return summary
    .split('\n')
    .map((line) => {
      if (doneItem) return line
      const m = line.match(/^(\s*[-*]\s+)\[( |x|X)\](\s+.+)$/)
      if (!m?.[3] || !m[3].includes(text)) return line
      doneItem = true
      return `${m[1]}[${checked ? 'x' : ' '}]${m[3]}`
    })
    .join('\n')
}

export function fixName(text: string, from: string, target: string): string {
  const esc = from.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (!esc) return text
  return text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'giu'), target)
}

export const meetingSystemBefore = (language: WorkspaceLanguage = 'en') =>
  `You prepare a 20-second summary for someone about to join a meeting, in ${LINGUA[language]}, from the notes of earlier meetings with the same people or on the same subject.

Answer only with JSON, like this: {"abertura": "...", "pontos": ["...", "...", "..."]}
- "abertura": one sentence with the most important thing to remember right now.
- "pontos": up to three, each one an open commitment, a decision that still holds, or something to ask or listen for.
- Nothing that is not in the notes. Do not say why the meeting exists or repeat the title, time or participants.`

export function meetingRequestBefore(title: string, previous: Meeting[]): string {
  return [
    `Upcoming meeting: ${title}`,
    '',
    ...previous.map((r) =>
      [
        `# ${r.titulo} (${new Date(r.inicio).toISOString().slice(0, 10)})`,
        (r.resumo || r.notas).trim().slice(0, 4000),
      ].join('\n'),
    ),
  ].join('\n')
}

export function readSummaryBefore(text: string): { abertura: string; pontos: string[] } | null {
  const m = text.match(/\{[\s\S]*\}/)
  if (!m) return null
  try {
    const o = JSON.parse(m[0]) as { abertura?: unknown; pontos?: unknown }
    const opening = typeof o.abertura === 'string' ? o.abertura.trim().slice(0, 300) : ''
    const points = Array.isArray(o.pontos)
      ? o.pontos
          .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          .map((p) => p.trim().slice(0, 300))
          .slice(0, 3)
      : []
    return opening ? { abertura: opening, pontos: points } : null
  } catch {
    return null
  }
}

export const summaryBeforeNotes = (r: { abertura: string; pontos: string[] }) =>
  ['### Before the meeting', `- ${r.abertura}`, ...r.pontos.map((p) => `- ${p}`), ''].join('\n')

export const systemChangeNotes = (language: WorkspaceLanguage = 'en') =>
  `You rewrite the notes of a meeting at the person's request, in ${LINGUA[language]}, in markdown in the same format.

Rules:
- Keep every decision, owner, deadline, number, name and open question. Do not make up anything that is not in the notes or the transcript.
- Keep the person's "### ", the "- [ ]" and the moments in brackets, like [12:30].
- Answer only with the new notes, with no comment before or after.`
