import {
  type Acesso,
  type Agente,
  acessoEfetivo,
  type EscopoConversa,
  escopoConversa,
  GRUPOS_FERRAMENTAS,
  type Id,
  menorAcesso,
  type ReducoesConversa,
  reducoesValidas,
} from '@broto/tipos'

type AgenteMotor = Pick<Agente, 'id' | 'acessos' | 'maquinaId'>

export function acessoNoMotor(agente: AgenteMotor, grupo: string, principalId: Id | null): Acesso {
  if (grupo === 'gestao') return acessoEfetivo(agente, grupo, principalId)
  if (grupo === 'computador' && !agente.maquinaId) return 'nenhum'
  return agente.acessos[grupo] ?? 'nenhum'
}

function comoNoMotor<T extends AgenteMotor>(agente: T, principalId: Id | null): T {
  const acessos: Record<string, Acesso> = { ...agente.acessos }
  for (const g of GRUPOS_FERRAMENTAS) acessos[g.id] = acessoNoMotor(agente, g.id, principalId)
  return { ...agente, acessos }
}

export function escopoDoMotor(
  agente: AgenteMotor,
  principalId: Id | null,
  reducoes: unknown,
): EscopoConversa {
  const r = reducoes === null ? null : reducoesValidas(reducoes)
  return escopoConversa(comoNoMotor(agente, principalId), principalId, r)
}

export function aplicaReducoes<T extends AgenteMotor>(
  agente: T,
  principalId: Id | null,
  reducoes: unknown,
): T {
  if (reducoes === null) {
    const acessos: Record<string, Acesso> = {}
    for (const chave of Object.keys(agente.acessos)) acessos[chave] = 'nenhum'
    for (const g of GRUPOS_FERRAMENTAS) acessos[g.id] = 'nenhum'
    return { ...agente, acessos, maquinaId: null }
  }
  const validas: ReducoesConversa = reducoesValidas(reducoes)
  const base = comoNoMotor(agente, principalId)
  const acessos: Record<string, Acesso> = { ...base.acessos }
  for (const [grupo, pedido] of Object.entries(validas)) {
    acessos[grupo] = menorAcesso(base.acessos[grupo] ?? 'nenhum', pedido)
  }
  return { ...agente, acessos }
}
