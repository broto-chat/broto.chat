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
      conta: { id: string | null; apelido: string; plano: string }
      limiteAte: number | null
    }

export type UsoDoPlano = {
  conexao: ConexaoDoPlano
  hoje: UsoDoPeriodo
  seteDias: UsoDoPeriodo
  mes: UsoDoPeriodo
  versaoPrecos: string
}

export interface LinhaDeUso {
  conta: { id: string } | null
  execucoes: number
  entrada: number
  saida: number
}
