import type { ContaIa, Id, Provedor } from '@broto/tipos'

export interface LinhaDeUso {
  provedor: Provedor | null
  modelo: string | null
  contaId: Id | null
  execucoes: number
  entrada: number
  saida: number
}

export interface UsoDoPeriodo {
  execucoes: number
  entrada: number
  saida: number
  /** o que custaria pela API, em dólar; null quando nenhum modelo tem preço conhecido */
  equivalente: number | null
}

export type ConexaoDoPlano =
  | { estado: 'sem_plano' }
  | {
      estado: 'conectado' | 'limit' | 'precisa_entrar' | 'desativado'
      conta: { id: Id; apelido: string; plano: string }
      limiteAte: number | null
    }

export interface UsoDoPlano {
  conexao: ConexaoDoPlano
  hoje: UsoDoPeriodo
  seteDias: UsoDoPeriodo
  mes: UsoDoPeriodo
}

type Custo = (provedor: Provedor, modelo: string, entrada: number, saida: number) => number | null

/** Soma só o que passou pelas contas de plano (login), sem olhar chave, e-mail nem credencial. */
export function somaPeriodo(linhas: LinhaDeUso[], contas: Set<Id>, custo: Custo): UsoDoPeriodo {
  const r: UsoDoPeriodo = { execucoes: 0, entrada: 0, saida: 0, equivalente: null }
  for (const l of linhas) {
    if (!l.contaId || !contas.has(l.contaId)) continue
    r.execucoes += l.execucoes
    r.entrada += l.entrada
    r.saida += l.saida
    if (l.provedor && l.modelo) {
      const v = custo(l.provedor, l.modelo, l.entrada, l.saida)
      if (v !== null) r.equivalente = (r.equivalente ?? 0) + v
    }
  }
  return r
}

/** A conta de plano que vale: a primeira (menor ordem) que não está desativada, senão a primeira. */
export function contaDoPlano(contas: ContaIa[]): ContaIa | null {
  const planos = contas.filter((c) => c.provedor === 'claude-code' && !c.removidaEm)
  planos.sort((a, b) => a.ordem - b.ordem)
  return planos.find((c) => c.estado !== 'disabled') ?? planos[0] ?? null
}

export function conexaoDoPlano(conta: ContaIa | null): ConexaoDoPlano {
  if (!conta) return { estado: 'sem_plano' }
  const estado =
    conta.estado === 'active'
      ? 'conectado'
      : conta.estado === 'limit'
        ? 'limit'
        : conta.estado === 'invalid'
          ? 'precisa_entrar'
          : 'desativado'
  return {
    estado,
    conta: { id: conta.id, apelido: conta.apelido, plano: conta.plano },
    limiteAte: conta.estado === 'limit' ? conta.limiteAte : null,
  }
}
