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
      /** `id` null: o login do Claude Code do próprio servidor. */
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
