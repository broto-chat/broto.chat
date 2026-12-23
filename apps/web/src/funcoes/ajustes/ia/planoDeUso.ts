export type UsoDoPeriodo = {
  execucoes: number
  entrada: number
  saida: number
  equivalente: number | null
}

export type ConexaoDoPlano =
  | { estado: 'sem_plano' }
  | {
      estado: 'conectado' | 'limite' | 'precisa_entrar' | 'desativado'
      conta: { id: string; apelido: string; plano: string }
      limiteAte: number | null
    }

export type UsoDoPlano = {
  conexao: ConexaoDoPlano
  hoje: UsoDoPeriodo
  seteDias: UsoDoPeriodo
  mes: UsoDoPeriodo
  versaoPrecos: string
}

export type VisaoDoPlano = 'vazio' | 'conectado' | 'limite' | 'erro'

export const visaoDoPlano = (c: ConexaoDoPlano): VisaoDoPlano =>
  c.estado === 'sem_plano'
    ? 'vazio'
    : c.estado === 'precisa_entrar' || c.estado === 'desativado'
      ? 'erro'
      : c.estado

export const totalDeTokens = (p: UsoDoPeriodo) => p.entrada + p.saida

export function horaDeVolta(limiteAte: number | null, agora = Date.now()): string | null {
  if (limiteAte === null || limiteAte <= agora) return null
  const d = new Date(limiteAte)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${hh}:${mm}`
}

export function maiorPeriodo(u: UsoDoPlano): number {
  return Math.max(1, totalDeTokens(u.hoje), totalDeTokens(u.seteDias), totalDeTokens(u.mes))
}
