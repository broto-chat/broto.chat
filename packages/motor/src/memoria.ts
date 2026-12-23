export interface LinhaConversa {
  id: string
  em: number
  autor: string
  texto: string
}

export const MINIMO_NO_TURNO = 6
export const DOBRA_A_PARTIR = 20
export const JANELA = 20

const POR_MENSAGEM = 1500

export function janela(linhas: LinhaConversa[], orcamentoEmCaracteres = 12_000, max = 40) {
  const saida: LinhaConversa[] = []
  let usado = 0
  for (let i = linhas.length - 1; i >= 0 && saida.length < max; i--) {
    const l = linhas[i] as LinhaConversa
    const custo = Math.min(l.texto.length, POR_MENSAGEM) + l.autor.length + 4
    if (saida.length >= MINIMO_NO_TURNO && usado + custo > orcamentoEmCaracteres) break
    usado += custo
    saida.unshift(l)
  }
  return { recentes: saida, deFora: linhas.length - saida.length }
}

export function depoisDo(linhas: LinhaConversa[], resumo: { ateId: string; ateEm: number } | null) {
  if (!resumo) return linhas
  const i = linhas.findIndex((l) => l.id === resumo.ateId)
  return i >= 0 ? linhas.slice(i + 1) : linhas.filter((l) => l.em > resumo.ateEm)
}

export const formata = (l: LinhaConversa) =>
  `${l.autor}: ${l.texto.length > POR_MENSAGEM ? `${l.texto.slice(0, POR_MENSAGEM)}…` : l.texto}`

const IMPORTA =
  /\b(decid|combinad|ficou|vamos|fechad|aprovad|prazo|at[ée] (dia|amanh|segunda|sexta)|não pode|nunca|sempre|importante|valor|R\$|US\$|\d{1,2}\/\d{1,2})/i

export function resumoExtrativo(anterior: string, linhas: LinhaConversa[], max = 4000) {
  const novas = linhas.map((l) => {
    const limite = IMPORTA.test(l.texto) ? 320 : 140
    const t = l.texto.replace(/\s+/g, ' ').trim()
    return `- ${l.autor}: ${t.length > limite ? `${t.slice(0, limite)}…` : t}`
  })
  const tudo = [anterior.trim(), ...novas].filter(Boolean).join('\n')
  return tudo.length > max ? `…${tudo.slice(tudo.length - max)}` : tudo
}

export const SISTEMA_RESUMO = [
  'You summarize a work conversation for an agent that will continue it.',
  'Merge the previous summary with the new messages into a single text, in the language of the conversation, in up to 400 words.',
  'Keep: decisions and who made them, open requests, deadlines, amounts, names, stated preferences and what was already delivered.',
  'Cut: greetings, repetitions and conversation without consequence. Do not invent anything.',
].join('\n')

export const pedidoResumo = (anterior: string, linhas: LinhaConversa[]) =>
  `${anterior ? `Previous summary:\n${anterior}\n\n` : ''}New messages:\n${linhas.map(formata).join('\n')}`
