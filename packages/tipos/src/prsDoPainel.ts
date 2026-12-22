import { traduz } from './i18n'
import type { Id } from './id'
import { registroTraduzido } from './registroTraduzido'
import type { AutoriaPr, PapelAutoria, PedidoVerificacao, VereditoPr } from './verificadorPr'

export type EstadoPrNoPainel = 'esperando' | 'aprovado' | 'reprovado' | 'vencido' | 'sem_verificador'

export interface PrNoPainel {
  repositorio: string
  numero: number
  ramo: string
  patchId: string
  autores: { agenteId: Id; nome: string; papeis: PapelAutoria[] }[]
  verificador: { id: Id; nome: string } | null
  veredito: 'aprova' | 'reprova' | null
  motivo: string
  estado: EstadoPrNoPainel
  em: number
}

export interface DadosPrsDoPainel {
  vereditos: VereditoPr[]
  pedidos: PedidoVerificacao[]
  autoria: AutoriaPr[]
  agentes: { id: Id; nome: string }[]
  agora: number
}

export const NOMES_DO_ESTADO_DO_PR: Record<EstadoPrNoPainel, string> = registroTraduzido({
  esperando: 'prs.state.waiting',
  aprovado: 'prs.state.approved',
  reprovado: 'prs.state.rejected',
  vencido: 'prs.state.expired',
  sem_verificador: 'prs.state.noVerifier',
})

export function montaPrsDoPainel(d: DadosPrsDoPainel): PrNoPainel[] {
  const nome = (id: Id) => d.agentes.find((a) => a.id === id)?.nome ?? traduz('inbox.agent')
  const grupos = new Map<string, { vereditos: VereditoPr[]; pedidos: PedidoVerificacao[] }>()
  const grupo = (repositorio: string, numero: number) => {
    const k = `${repositorio}#${numero}`
    const g = grupos.get(k) ?? { vereditos: [], pedidos: [] }
    grupos.set(k, g)
    return g
  }
  for (const v of d.vereditos) grupo(v.repositorio, v.numero).vereditos.push(v)
  for (const p of d.pedidos) grupo(p.repositorio, p.numero).pedidos.push(p)
  const prs: PrNoPainel[] = []
  for (const g of grupos.values()) {
    const ultimoV = [...g.vereditos].sort((a, b) => b.em - a.em)[0]
    const ultimoP = [...g.pedidos].sort((a, b) => b.atualizadoEm - a.atualizadoEm)[0]
    const doV = ultimoV && (!ultimoP || ultimoV.em >= ultimoP.criadoEm)
    const ref = (doV ? ultimoV : ultimoP) as VereditoPr | PedidoVerificacao
    const patchId = ref.patchId
    const ramo = ref.ramo
    const daAutoria = d.autoria.filter(
      (a) => a.repositorio === ref.repositorio && ((ramo && a.ramo === ramo) || a.patchId === patchId),
    )
    const papeis = new Map<Id, Set<PapelAutoria>>()
    for (const a of daAutoria) papeis.set(a.agenteId, (papeis.get(a.agenteId) ?? new Set()).add(a.papel))
    const autores = [...papeis].map(([agenteId, p]) => ({ agenteId, nome: nome(agenteId), papeis: [...p] }))
    const pedido = g.pedidos.find((p) => p.patchId === patchId)
    if (pedido && !papeis.has(pedido.autorId))
      autores.push({ agenteId: pedido.autorId, nome: nome(pedido.autorId), papeis: ['asked_to_merge'] })
    const v = g.vereditos
      .filter((x) => x.patchId === patchId && !papeis.has(x.verificadorId))
      .sort((a, b) => b.em - a.em)[0]
    const estado: EstadoPrNoPainel = v
      ? v.valeAte <= d.agora
        ? 'vencido'
        : v.aprovado
          ? 'aprovado'
          : 'reprovado'
      : pedido && pedido.estado !== 'requested' && pedido.estado !== 'answered'
        ? 'sem_verificador'
        : 'esperando'
    const verificadorId = v?.verificadorId ?? pedido?.verificadorId ?? null
    prs.push({
      repositorio: ref.repositorio,
      numero: ref.numero,
      ramo,
      patchId,
      autores,
      verificador: verificadorId ? { id: verificadorId, nome: v?.verificador ?? nome(verificadorId) } : null,
      veredito: v ? (v.aprovado ? 'aprova' : 'reprova') : null,
      motivo: v?.motivo ?? '',
      estado,
      em: Math.max(ultimoV?.em ?? 0, ultimoP?.atualizadoEm ?? 0),
    })
  }
  return prs.sort((a, b) => b.em - a.em).slice(0, 30)
}
