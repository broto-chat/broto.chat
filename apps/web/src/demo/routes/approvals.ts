import type { Approval } from '@broto/types'
import { agent, createDemoVaultItem, register } from '../criadores'
import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import { approvals, continuations, eu, notify, now, RequestError, vault } from '../state'

function decide(approval: Approval, decision: 'approved' | 'declined', always: boolean) {
  if (approval.estado !== 'pending') throw new RequestError(409, 'This approval has already been decided.')
  Object.assign(approval, { estado: decision, decididaPor: eu.id, decididaEm: now() })
  notify({ tipo: 'aprovacao', aprovacao: approval })
  register(
    decision === 'approved' ? 'aprovacao.aprovada' : 'aprovacao.recusada',
    `${decision === 'approved' ? 'Approved' : 'Declined'}: ${approval.titulo}`,
    {
      tipo: 'person',
      id: eu.id,
    },
  )
  if (always && decision === 'approved' && approval.liberavel) {
    const a = agent(approval.agenteId)
    if (a && !a.sempreAprovado.includes(approval.ferramenta)) {
      a.sempreAprovado = [...a.sempreAprovado, approval.ferramenta]
      notify({ tipo: 'agente', agente: a })
    }
  }
  continuations.get(approval.execucaoId)?.()
  return approval
}

export function approvalsRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3] = p.partes
  const b = p.corpo
  switch (r2) {
    case 'aprovacoes': {
      if (!r3) {
        const state = p.busca.get('estado')
        return [200, approvals.filter((a) => !state || a.estado === state)]
      }
      const approval = ensure(approvals.find((x) => x.id === r3))
      if (approval.ferramenta === 'vault_request' && b.decisao !== 'declined') {
        if (approval.estado !== 'pending')
          throw new RequestError(409, 'This approval has already been decided.')
        if (!b.valor) throw new RequestError(400, 'Enter the value to store.')
        const args = approval.argumentos as { tipo?: string; nome?: string; site?: string; motivo?: string }
        const name = String(args.nome ?? 'CHAVE')
        const existing = vault.find((x) => x.nome.toLowerCase() === name.toLowerCase())
        if (existing)
          Object.assign(existing, {
            atualizadoEm: now(),
            ...(b.usuario ? { usuario: String(b.usuario) } : {}),
          })
        else
          createDemoVaultItem({
            tipo: args.tipo === 'login' ? 'login' : 'chave',
            nome: name,
            site: args.site ?? '',
            usuario: String(b.usuario ?? ''),
            descricao: args.motivo ?? '',
            agentes: [approval.agenteId],
          })
      }
      return [200, decide(approval, b.decisao === 'declined' ? 'declined' : 'approved', Boolean(b.sempre))]
    }
  }
  return undefined
}
