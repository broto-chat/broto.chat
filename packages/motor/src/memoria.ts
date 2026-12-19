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
  'Você resume uma conversa de trabalho para um agente que vai continuar nela.',
  'Junte o resumo anterior com as mensagens novas num texto só, em português, em até 400 palavras.',
  'Guarde: decisões e quem decidiu, pedidos em aberto, prazos, valores, nomes, preferências ditas e o que já foi entregue.',
  'Corte: cumprimentos, repetições e conversa sem consequência. Não invente nada.',
].join('\n')

export const pedidoResumo = (anterior: string, linhas: LinhaConversa[]) =>
  `${anterior ? `Resumo anterior:\n${anterior}\n\n` : ''}Mensagens novas:\n${linhas.map(formata).join('\n')}`
