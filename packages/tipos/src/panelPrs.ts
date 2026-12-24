import { translate } from './i18n'
import type { Id } from './id'
import type { AuthorshipRole, CheckRequest, PrAuthorship, PrVerdict } from './prVerifier'
import { translatedRecord } from './translatedRecord'

export type PanelPrState = 'esperando' | 'aprovado' | 'reprovado' | 'vencido' | 'sem_verificador'

export interface PanelPr {
  repositorio: string
  numero: number
  ramo: string
  patchId: string
  autores: { agenteId: Id; nome: string; papeis: AuthorshipRole[] }[]
  verificador: { id: Id; nome: string } | null
  veredito: 'approve' | 'reject' | null
  motivo: string
  estado: PanelPrState
  em: number
}

export interface PanelPrsData {
  vereditos: PrVerdict[]
  pedidos: CheckRequest[]
  autoria: PrAuthorship[]
  agentes: { id: Id; nome: string }[]
  agora: number
}

export const PR_STATE_NAMES: Record<PanelPrState, string> = translatedRecord({
  esperando: 'prs.state.waiting',
  aprovado: 'prs.state.approved',
  reprovado: 'prs.state.rejected',
  vencido: 'prs.state.expired',
  sem_verificador: 'prs.state.noVerifier',
})

export function buildPanelPrs(d: PanelPrsData): PanelPr[] {
  const name = (id: Id) => d.agentes.find((a) => a.id === id)?.nome ?? translate('inbox.agent')
  const groups = new Map<string, { vereditos: PrVerdict[]; pedidos: CheckRequest[] }>()
  const group = (repository: string, number: number) => {
    const k = `${repository}#${number}`
    const g = groups.get(k) ?? { vereditos: [], pedidos: [] }
    groups.set(k, g)
    return g
  }
  for (const v of d.vereditos) group(v.repositorio, v.numero).vereditos.push(v)
  for (const p of d.pedidos) group(p.repositorio, p.numero).pedidos.push(p)
  const prs: PanelPr[] = []
  for (const g of groups.values()) {
    const lastV = [...g.vereditos].sort((a, b) => b.em - a.em)[0]
    const lastP = [...g.pedidos].sort((a, b) => b.atualizadoEm - a.atualizadoEm)[0]
    const ofV = lastV && (!lastP || lastV.em >= lastP.criadoEm)
    const ref = (ofV ? lastV : lastP) as PrVerdict | CheckRequest
    const patchId = ref.patchId
    const branch = ref.ramo
    const ofAuthorship = d.autoria.filter(
      (a) => a.repositorio === ref.repositorio && ((branch && a.ramo === branch) || a.patchId === patchId),
    )
    const roles = new Map<Id, Set<AuthorshipRole>>()
    for (const a of ofAuthorship) roles.set(a.agenteId, (roles.get(a.agenteId) ?? new Set()).add(a.papel))
    const authors = [...roles].map(([agentId, p]) => ({
      agenteId: agentId,
      nome: name(agentId),
      papeis: [...p],
    }))
    const request = g.pedidos.find((p) => p.patchId === patchId)
    if (request && !roles.has(request.autorId))
      authors.push({ agenteId: request.autorId, nome: name(request.autorId), papeis: ['asked_to_merge'] })
    const v = g.vereditos
      .filter((x) => x.patchId === patchId && !roles.has(x.verificadorId))
      .sort((a, b) => b.em - a.em)[0]
    const state: PanelPrState = v
      ? v.valeAte <= d.agora
        ? 'vencido'
        : v.aprovado
          ? 'aprovado'
          : 'reprovado'
      : request && request.estado !== 'requested' && request.estado !== 'answered'
        ? 'sem_verificador'
        : 'esperando'
    const verifierId = v?.verificadorId ?? request?.verificadorId ?? null
    prs.push({
      repositorio: ref.repositorio,
      numero: ref.numero,
      ramo: branch,
      patchId,
      autores: authors,
      verificador: verifierId ? { id: verifierId, nome: v?.verificador ?? name(verifierId) } : null,
      veredito: v ? (v.aprovado ? 'approve' : 'reject') : null,
      motivo: v?.motivo ?? '',
      estado: state,
      em: Math.max(lastV?.em ?? 0, lastP?.atualizadoEm ?? 0),
    })
  }
  return prs.sort((a, b) => b.em - a.em).slice(0, 30)
}
