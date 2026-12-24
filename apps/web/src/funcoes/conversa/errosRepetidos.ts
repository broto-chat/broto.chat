import type { Mensagem } from '@broto/tipos'

export interface MensagemNaLinha {
  m: Mensagem
  vezes: number
  ids: string[]
}

function chaveDoErro(m: Mensagem): string | null {
  if (m.autorTipo !== 'agente' || m.texto.trim() || m.respostas) return null
  const erros = m.partes.filter((p) => p.tipo === 'erro')
  const [erro] = erros
  if (!erro || erros.length > 1 || m.partes.some((p) => p.tipo !== 'erro' && p.tipo !== 'passos')) return null
  return JSON.stringify([m.autorId, erro.codigo ? [erro.codigo, erro.conta] : erro.texto])
}

export function juntaErrosRepetidos(mensagens: Mensagem[]): MensagemNaLinha[] {
  const fora: MensagemNaLinha[] = []
  for (const m of mensagens) {
    const anterior = fora.at(-1)
    const chave = chaveDoErro(m)
    if (anterior && chave && chaveDoErro(anterior.m) === chave)
      fora[fora.length - 1] = { m, vezes: anterior.vezes + 1, ids: [...anterior.ids, m.id] }
    else fora.push({ m, vezes: 1, ids: [m.id] })
  }
  return fora
}
