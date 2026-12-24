import {
  MEETING_MODELS,
  type Meeting,
  type MeetingModel,
  type MeetingSnippet,
  type WorkspaceLanguage,
} from '@broto/types'
import { tiraEco } from './transcricaoDaReuniao'

const LINGUA: Record<WorkspaceLanguage, string> = {
  en: 'English',
  'pt-BR': 'Brazilian Portuguese',
  es: 'Spanish',
}

export const marcaDeTempo = (ms: number) => {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0')
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export const tituloPadrao = (inicio: number, fuso?: string) =>
  `Meeting on ${new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    ...(fuso ? { timeZone: fuso } : {}),
  }).format(inicio)}`

export const cruzam = (a: Pick<MeetingSnippet, 'inicioMs' | 'fimMs'>, b: typeof a, folgaMs = 1500) =>
  !(a.fimMs + folgaMs < b.inicioMs || b.fimMs + folgaMs < a.inicioMs)

export function ehEco(
  microfone: Pick<MeetingSnippet, 'inicioMs' | 'fimMs' | 'texto'>,
  sistema: typeof microfone,
) {
  return cruzam(microfone, sistema) && tiraEco(microfone.texto, sistema.texto) === null
}

export function transcricaoEmTexto(trechos: MeetingSnippet[], nome: string): string {
  const linhas: string[] = []
  let ultimo: { quem: string; texto: string[]; em: number } | null = null
  const fecha = () => {
    if (ultimo) linhas.push(`[${marcaDeTempo(ultimo.em)}] ${ultimo.quem}: ${ultimo.texto.join(' ')}`)
  }
  for (const t of [...trechos].sort((a, b) => a.inicioMs - b.inicioMs)) {
    const quem = t.quem === 'eu' ? nome : 'Others'
    if (ultimo && ultimo.quem === quem) ultimo.texto.push(t.texto.trim())
    else {
      fecha()
      ultimo = { quem, texto: [t.texto.trim()], em: t.inicioMs }
    }
  }
  fecha()
  return linhas.join('\n')
}

export function sistemaDoResumo(modelo: MeetingModel = 'general', idioma: WorkspaceLanguage = 'en'): string {
  const m =
    MEETING_MODELS.find((x) => x.id === modelo) ?? (MEETING_MODELS[0] as (typeof MEETING_MODELS)[number])
  return `You write the final notes of a meeting, in ${LINGUA[idioma]}, from the notes the person took and the transcript.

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

export const sistemaDaPergunta = (idioma: WorkspaceLanguage = 'en') =>
  `You answer questions about meetings, in ${LINGUA[idioma]}, using only what is in the notes, summaries and transcripts that come along.

Rules:
- Short and direct, in markdown. Bullets when the answer is a list.
- When it helps to check, say which meeting it came from and, if it came from the transcript, the moment in brackets, like [12:30].
- If the answer is not in the material, say it does not appear in the meetings. Do not make it up.
- Requests for text (a follow-up email, a message to the team, a plan) come ready to copy, with no comment before or after.`

export function materialDaReuniao(r: Meeting, trechos: MeetingSnippet[], nome: string): string {
  return [pedidoDeResumo(r, trechos, nome), '', '## Summary', r.resumo?.trim() || '(no summary)'].join('\n')
}

export function materialDeVarias(rs: Meeting[]): string {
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

export function pedidoDePergunta(
  material: string,
  historico: { pergunta: string; resposta: string }[],
  pergunta: string,
) {
  const antes = historico
    .slice(-4)
    .map(
      (h) => `Question: ${h.pergunta}
Answer: ${h.resposta}`,
    )
    .join('\n\n')
  return [material, ...(antes ? ['', '## Previous questions', antes] : []), '', '## Question', pergunta].join(
    '\n',
  )
}

export function pedidoDeResumo(
  r: Meeting,
  trechos: MeetingSnippet[],
  nome: string,
  dicionario: string[] = [],
): string {
  const partes = [`Meeting: ${r.titulo}`, `Recorded by: ${nome}`]
  if (dicionario.length) partes.push(`Correct names: ${dicionario.slice(0, 100).join(', ')}`)
  if (r.evento?.participantes.length)
    partes.push(
      `Invited participants: ${r.evento.participantes.map((p) => (p.nome ? `${p.nome} <${p.email}>` : p.email)).join(', ')}`,
    )
  if (r.fim) partes.push(`Duration: ${marcaDeTempo(r.fim - r.inicio)}`)
  const antes = r.notasInicio?.trim() ?? ''
  if (antes) partes.push('', '## Notes from before the meeting', antes)
  const durante = antes && r.notas.startsWith(antes) ? r.notas.slice(antes.length).trim() : r.notas.trim()
  partes.push(
    '',
    antes ? '## Notes from the person during the meeting' : '## Notes from the person',
    durante || '(none)',
  )
  partes.push('', '## Transcript', transcricaoEmTexto(trechos, nome) || '(empty)')
  return partes.join('\n')
}

export function separaTitulo(texto: string): { resumo: string; titulo: string | null } {
  const linhas = texto.trim().split('\n')
  const ultima = linhas[linhas.length - 1]?.trim() ?? ''
  const m = ultima.match(/^\**(?:t[íi]tulo|title)\**:\**\s*\**(.+?)\**$/i)
  if (!m?.[1]) return { resumo: texto.trim(), titulo: null }
  return {
    resumo: linhas.slice(0, -1).join('\n').trim(),
    titulo:
      m[1]
        .replace(/^["“]|["”]$/g, '')
        .trim()
        .slice(0, 120) || null,
  }
}

export function resumoSemIa(r: Meeting, trechos: MeetingSnippet[], nome: string): string {
  const partes: string[] = []
  if (r.notas.trim()) partes.push('### Your notes', r.notas.trim())
  const falas = transcricaoEmTexto(trechos, nome).split('\n').filter(Boolean)
  if (falas.length)
    partes.push(
      '### What was said',
      ...falas.slice(0, 8).map((l) => `- ${l.replace(/^\[[\d:]+\] /, '')}`),
      ...(falas.length > 8 ? [`- and ${falas.length - 8} more lines in the transcript`] : []),
    )
  partes.push(
    '',
    '_Summary without AI: connect a provider in Settings › AI and usage for the decisions and next steps._',
  )
  return partes.join('\n')
}

const MARCA_NO_FIM = /\s*\[(\d{1,2}:\d{2}(?::\d{2})?)\]\s*$/

export function extraiAcoes(
  resumo: string,
): { texto: string; dono: string | null; prazo: string | null; feita: boolean }[] {
  const acoes: { texto: string; dono: string | null; prazo: string | null; feita: boolean }[] = []
  for (const linha of resumo.split('\n')) {
    const m = linha.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.+)$/)
    if (!m?.[2]) continue
    let corpo = m[2].replace(MARCA_NO_FIM, '').replace(/\*\*/g, '').trim()
    let prazo: string | null = null
    const p = corpo.match(/\s*\(([^()]{1,60})\)\s*$/)
    if (p?.[1]) {
      prazo = p[1].trim()
      corpo = corpo.slice(0, p.index).trim()
    }
    let dono: string | null = null
    const d = corpo.match(/^([^:]{1,40}):\s+(.+)$/)
    if (d?.[1] && d[2]) {
      dono = d[1].trim()
      corpo = d[2].trim()
    }
    if (corpo) acoes.push({ texto: corpo, dono, prazo, feita: m[1] !== ' ' })
  }
  return acoes
}

export function marcaAcaoNoResumo(resumo: string, texto: string, feita: boolean): string {
  let feito = false
  return resumo
    .split('\n')
    .map((linha) => {
      if (feito) return linha
      const m = linha.match(/^(\s*[-*]\s+)\[( |x|X)\](\s+.+)$/)
      if (!m?.[3] || !m[3].includes(texto)) return linha
      feito = true
      return `${m[1]}[${feita ? 'x' : ' '}]${m[3]}`
    })
    .join('\n')
}

export function corrigeNome(texto: string, de: string, para: string): string {
  const esc = de.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (!esc) return texto
  return texto.replace(new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'giu'), para)
}

export const sistemaAntesDaReuniao = (idioma: WorkspaceLanguage = 'en') =>
  `You prepare a 20-second summary for someone about to join a meeting, in ${LINGUA[idioma]}, from the notes of earlier meetings with the same people or on the same subject.

Answer only with JSON, like this: {"abertura": "...", "pontos": ["...", "...", "..."]}
- "abertura": one sentence with the most important thing to remember right now.
- "pontos": up to three, each one an open commitment, a decision that still holds, or something to ask or listen for.
- Nothing that is not in the notes. Do not say why the meeting exists or repeat the title, time or participants.`

export function pedidoAntesDaReuniao(titulo: string, anteriores: Meeting[]): string {
  return [
    `Upcoming meeting: ${titulo}`,
    '',
    ...anteriores.map((r) =>
      [
        `# ${r.titulo} (${new Date(r.inicio).toISOString().slice(0, 10)})`,
        (r.resumo || r.notas).trim().slice(0, 4000),
      ].join('\n'),
    ),
  ].join('\n')
}

export function leResumoAntes(texto: string): { abertura: string; pontos: string[] } | null {
  const m = texto.match(/\{[\s\S]*\}/)
  if (!m) return null
  try {
    const o = JSON.parse(m[0]) as { abertura?: unknown; pontos?: unknown }
    const abertura = typeof o.abertura === 'string' ? o.abertura.trim().slice(0, 300) : ''
    const pontos = Array.isArray(o.pontos)
      ? o.pontos
          .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
          .map((p) => p.trim().slice(0, 300))
          .slice(0, 3)
      : []
    return abertura ? { abertura, pontos } : null
  } catch {
    return null
  }
}

export const notasDoResumoAntes = (r: { abertura: string; pontos: string[] }) =>
  ['### Before the meeting', `- ${r.abertura}`, ...r.pontos.map((p) => `- ${p}`), ''].join('\n')

export const sistemaMudaNotas = (idioma: WorkspaceLanguage = 'en') =>
  `You rewrite the notes of a meeting at the person's request, in ${LINGUA[idioma]}, in markdown in the same format.

Rules:
- Keep every decision, owner, deadline, number, name and open question. Do not make up anything that is not in the notes or the transcript.
- Keep the person's "### ", the "- [ ]" and the moments in brackets, like [12:30].
- Answer only with the new notes, with no comment before or after.`
