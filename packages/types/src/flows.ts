import type { Id } from './id'

export const MAX_CHAIN = 6

export function textMarked(text: string, agents: { id: Id; nome: string }[]): Id[] {
  const findings: Id[] = []
  const low = text.toLowerCase()
  for (const a of agents) {
    const name = a.nome.toLowerCase()
    if (!name) continue
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const end = '(?![\\p{L}\\d_-])'
    const withAt = new RegExp(`(^|[^\\p{L}\\d_.])@${esc}${end}`, 'u')
    const inStart = new RegExp(`(^|\\n)\\s*((oi|ei|olá|ola|e aí|e ai|hi|hey|hello),?\\s+)?${esc}${end}`, 'u')
    const called = new RegExp(`(^|[^\\p{L}\\d_@-])${esc}\\s*[,:]`, 'u')
    if (withAt.test(low) || inStart.test(low) || called.test(low)) findings.push(a.id)
  }
  return findings
}

export interface ChannelMessage {
  autorTipo: 'person' | 'agent' | 'integration' | 'system'
  autorId: Id | null
  criadoEm: number
}

export function whoReplyWithoutMark(d: {
  agora: number
  agentesDoCanal: Id[]
  thread: ChannelMessage[]
  canal: ChannelMessage[]
  janelaMs?: number
}): Id | null {
  const inChannel = new Set(d.agentesDoCanal)
  const lastAgent = (ms: ChannelMessage[], since: number) =>
    [...ms]
      .reverse()
      .find((m) => m.autorTipo === 'agent' && m.autorId && inChannel.has(m.autorId) && m.criadoEm >= since)
      ?.autorId ?? null
  const ofThread = lastAgent(d.thread, 0)
  if (ofThread) return ofThread
  const recent = lastAgent(d.canal, d.agora - (d.janelaMs ?? 3 * 3_600_000))
  if (recent) return recent
  return d.agentesDoCanal.length === 1 ? (d.agentesDoCanal[0] as Id) : null
}

export function keyDepth(key: string | null | undefined): number {
  const m = /^(fala|marca):[^:]+:[^:]+:(\d+)$/.exec(key ?? '')
  return m ? Number(m[2]) : key?.startsWith('fala:') ? 1 : 0
}

const words = (t: string) =>
  new Set(
    t
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .split(/[^\p{L}\d#]+/u)
      .filter((p) => p.length > 2),
  )

export function equalAlmost(a: string, b: string, limit = 0.5): boolean {
  const x = words(a)
  const y = words(b)
  if (!x.size || !y.size) return false
  let common = 0
  for (const p of x) if (y.has(p)) common++
  return common / (x.size + y.size - common) >= limit
}

const ABILITY =
  /(?<!\p{L})(posso|consigo|d[aá] (pra|para)|se (voc[eê] )?(quiser|pedir|precisar|preferir)|i can|i'?m able to|if you (want|like|ask|need))(?!\p{L})/u
const INABILITY = /(?<!\p{L})(n[aã]o (posso|consigo|d[aá])|i can(no|')t)(?!\p{L})/u
const ANY_EVENT = /(aviso|conto|retorno) (quando|assim que) (um|uma|algum|alguma)(?!\p{L}| d[oa]s )/u
const COMMITMENT = /(volto a (olhar|conferir|ver|checar)|vou conferir de novo|(confiro|olho) de novo)/u
const DELAY = /(daqui|volto (aqui|nisso)|(?<!\p{L})in \d+ ?(min|h))/u
const LIST_ITEM = /^\s*([-*•]|\d+[.)])\s/u

function sentencesWithContext(text: string): [string, string][] {
  let intro = ''
  return text.split(/\n+/).flatMap((line) => {
    const item = LIST_ITEM.test(line)
    const context = item ? intro : ''
    if (!item) intro = line
    return line.split(/(?<=[.!?;:])\s+/).map((s): [string, string] => [s, context])
  })
}

function describesAbility(sentence: string, intro: string): boolean {
  if (DELAY.test(sentence) || COMMITMENT.test(sentence)) return false
  if (ANY_EVENT.test(sentence)) return true
  const around = `${intro} ${sentence}`
  return ABILITY.test(around) && !INABILITY.test(around)
}

export function promisedReturn(text: string): number | null {
  const t = text.toLowerCase()
  const promise =
    /(volto a (olhar|conferir|ver|checar)|volto (aqui|nisso|daqui)|te (conto|aviso|falo)|(aviso|conto|retorno) (quando|assim que|em seguida|daqui)|assim que (ele|ela|eles|elas|o \p{L}+|a \p{L}+) (responder|terminar|voltar)|confiro de novo|vou conferir de novo|olho de novo|sigo quando|continuo quando|quando (terminar|terminarem|acabar|acabarem)|aguardando (o fim|terminar|acabar)|i'?ll (check|look) (back|again|in)|i will (check|look) (back|again)|i'?ll (get|come) back|will (report|get) back|once (it|they|he|she) (finish|finishes|finished|responds?|replies)|when (it|they) (finish|finishes)|waiting (for (it|them) )?to finish)/u
  if (!sentencesWithContext(t).some(([s, intro]) => promise.test(s) && !describesAbility(s, intro)))
    return null
  const numbers: Record<string, number> = {
    uma: 1,
    um: 1,
    duas: 2,
    dois: 2,
    tres: 3,
    três: 3,
    quatro: 4,
    meia: 0.5,
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    ten: 10,
    half: 0.5,
  }
  const m =
    /(?:daqui a|in) (\d+|uma|um|duas|dois|tr[eê]s|quatro|meia|one|two|three|four|five|ten|half) ?(min|minutes?|minutos?|h|hours?|horas?)/u.exec(
      t,
    )
  if (m) {
    const n = Number(m[1]) || numbers[m[1] as string] || 1
    return Math.round(Math.min(24 * 60, m[2]?.startsWith('h') ? n * 60 : n))
  }
  return 30
}
