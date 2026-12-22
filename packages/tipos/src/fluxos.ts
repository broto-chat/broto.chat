import type { Id } from './id'

export const MAX_CADEIA = 6

export function marcadosNoTexto(texto: string, agentes: { id: Id; nome: string }[]): Id[] {
  const achados: Id[] = []
  const baixo = texto.toLowerCase()
  for (const a of agentes) {
    const nome = a.nome.toLowerCase()
    if (!nome) continue
    const esc = nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const fim = '(?![\\p{L}\\d_-])'
    const comArroba = new RegExp(`(^|[^\\p{L}\\d_.])@${esc}${fim}`, 'u')
    const noComeco = new RegExp(`(^|\\n)\\s*((oi|ei|olá|ola|e aí|e ai|hi|hey|hello),?\\s+)?${esc}${fim}`, 'u')
    const chamado = new RegExp(`(^|[^\\p{L}\\d_@-])${esc}\\s*[,:]`, 'u')
    if (comArroba.test(baixo) || noComeco.test(baixo) || chamado.test(baixo)) achados.push(a.id)
  }
  return achados
}

export interface MensagemDoCanal {
  autorTipo: 'pessoa' | 'agente' | 'integracao' | 'sistema'
  autorId: Id | null
  criadoEm: number
}

export function quemRespondeSemMarca(d: {
  agora: number
  agentesDoCanal: Id[]
  thread: MensagemDoCanal[]
  canal: MensagemDoCanal[]
  janelaMs?: number
}): Id | null {
  const noCanal = new Set(d.agentesDoCanal)
  const ultimoAgente = (ms: MensagemDoCanal[], desde: number) =>
    [...ms]
      .reverse()
      .find((m) => m.autorTipo === 'agente' && m.autorId && noCanal.has(m.autorId) && m.criadoEm >= desde)
      ?.autorId ?? null
  const daThread = ultimoAgente(d.thread, 0)
  if (daThread) return daThread
  const recente = ultimoAgente(d.canal, d.agora - (d.janelaMs ?? 3 * 3_600_000))
  if (recente) return recente
  return d.agentesDoCanal.length === 1 ? (d.agentesDoCanal[0] as Id) : null
}

export function profundidadeDaChave(chave: string | null | undefined): number {
  const m = /^(fala|marca):[^:]+:[^:]+:(\d+)$/.exec(chave ?? '')
  return m ? Number(m[2]) : chave?.startsWith('fala:') ? 1 : 0
}

const palavras = (t: string) =>
  new Set(
    t
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .split(/[^\p{L}\d#]+/u)
      .filter((p) => p.length > 2),
  )

export function quaseIgual(a: string, b: string, limite = 0.5): boolean {
  const x = palavras(a)
  const y = palavras(b)
  if (!x.size || !y.size) return false
  let comum = 0
  for (const p of x) if (y.has(p)) comum++
  return comum / (x.size + y.size - comum) >= limite
}

export function prometeuVoltar(texto: string): number | null {
  const t = texto.toLowerCase()
  const promessa =
    /(volto a (olhar|conferir|ver|checar)|volto (aqui|nisso|daqui)|te (conto|aviso|falo)|(aviso|conto|retorno) (quando|assim que|em seguida|daqui)|assim que (ele|ela|eles|elas|o \p{L}+|a \p{L}+) (responder|terminar|voltar)|confiro de novo|vou conferir de novo|olho de novo|sigo quando|continuo quando|quando (terminar|terminarem|acabar|acabarem)|aguardando (o fim|terminar|acabar)|i'?ll (check|look) (back|again|in)|i will (check|look) (back|again)|i'?ll (get|come) back|will (report|get) back|once (it|they|he|she) (finish|finishes|finished|responds?|replies)|when (it|they) (finish|finishes)|waiting (for (it|them) )?to finish)/u
  if (!promessa.test(t)) return null
  const numeros: Record<string, number> = {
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
    const n = Number(m[1]) || numeros[m[1] as string] || 1
    return Math.round(Math.min(24 * 60, m[2]?.startsWith('h') ? n * 60 : n))
  }
  return 30
}
