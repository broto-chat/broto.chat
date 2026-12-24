import type { MeetingSnippet } from '@broto/types'

export type Origem = 'pessoa' | 'ia'

export type BlocoDasNotas =
  | { tipo: 'titulo'; texto: string; linha: number }
  | {
      tipo: 'item' | 'paragrafo'
      linha: number
      texto: string
      nivel: number
      tarefa: boolean | null
      origem: Origem
      fonte: MeetingSnippet | null
      citada: boolean
    }

const VAZIAS = new Set(
  'que para com uma por dos das nos nas pelo pela mas foi ser sao tem vai como mais isso esse essa este esta ate sobre entre quando onde ele ela eles elas voce nao sim ja so bem tambem ficou fica'.split(
    ' ',
  ),
)

export const palavrasQueContam = (t: string) =>
  new Set(
    t
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((p) => p.length > 2 && !VAZIAS.has(p)),
  )

const comuns = (a: Set<string>, b: Set<string>) => {
  let n = 0
  for (const p of a) if (b.has(p)) n++
  return n
}

export function blocosDasNotas(resumo: string, notas: string, trechos: MeetingSnippet[]): BlocoDasNotas[] {
  const anotadas = notas
    .split('\n')
    .map((l) => palavrasQueContam(l))
    .filter((p) => p.size >= 1)
  const falas = trechos.map((t) => ({ t, p: palavrasQueContam(t.texto) }))
  const blocos: BlocoDasNotas[] = []
  for (const [n, linha] of resumo.replace(/\r/g, '').split('\n').entries()) {
    if (!linha.trim()) continue
    const titulo = linha.match(/^\s*#{1,6}\s+(.+)$/)
    if (titulo?.[1]) {
      blocos.push({ tipo: 'titulo', texto: titulo[1].trim(), linha: n })
      continue
    }
    const item = linha.match(/^(\s*)[-*•]\s+(?:\[( |x|X)\]\s+)?(.*)$/)
    let texto = (item ? (item[3] ?? '') : linha).trim()
    const marca = texto.match(/\s*\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]\s*$/)
    let citado: number | null = null
    if (marca) {
      const [h, m, s] = marca[3] ? [marca[1], marca[2], marca[3]] : ['0', marca[1], marca[2]]
      citado = (Number(h) * 3600 + Number(m) * 60 + Number(s)) * 1000
      texto = texto.slice(0, marca.index).trim()
    }
    if (!texto) continue
    const p = palavrasQueContam(texto)
    const daPessoa = anotadas.some((n) => {
      const c = comuns(n, p)
      return c / n.size >= 0.6 && c / Math.max(1, p.size) >= 0.25
    })
    let fonte: MeetingSnippet | null = citado === null ? null : falaDoMomento(trechos, citado)
    let melhor = fonte ? 1 : 0
    for (const f of fonte ? [] : falas) {
      const c = comuns(p, f.p)
      const nota = c / Math.max(1, p.size)
      if (c >= 2 && nota >= 0.3 && nota > melhor) {
        melhor = nota
        fonte = f.t
      }
    }
    blocos.push({
      tipo: item ? 'item' : 'paragrafo',
      linha: n,
      texto,
      nivel: item ? Math.floor((item[1]?.replace(/\t/g, '  ').length ?? 0) / 2) : 0,
      tarefa: item?.[2] === undefined ? null : item[2].toLowerCase() === 'x',
      origem: daPessoa ? 'pessoa' : 'ia',
      fonte,
      citada: Boolean(fonte && citado !== null),
    })
  }
  return blocos
}

export function falaDoMomento(trechos: MeetingSnippet[], ms: number): MeetingSnippet | null {
  const dentro = trechos.find((t) => t.inicioMs - 1000 <= ms && ms <= t.fimMs + 1000)
  if (dentro) return dentro
  let melhor: MeetingSnippet | null = null
  for (const t of trechos)
    if (
      Math.abs(t.inicioMs - ms) <= 30_000 &&
      (!melhor || Math.abs(t.inicioMs - ms) < Math.abs(melhor.inicioMs - ms))
    )
      melhor = t
  return melhor
}
