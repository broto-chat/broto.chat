export interface LinhaDeUso {
  conta: { id: string } | null
  execucoes: number
  entrada: number
  saida: number
}

export function usoPorConta(linhas: LinhaDeUso[]) {
  const uso = new Map<string, { execucoes: number; tokens: number }>()
  for (const l of linhas) {
    if (!l.conta) continue
    const u = uso.get(l.conta.id) ?? { execucoes: 0, tokens: 0 }
    uso.set(l.conta.id, {
      execucoes: u.execucoes + l.execucoes,
      tokens: u.tokens + l.entrada + l.saida,
    })
  }
  return uso
}
