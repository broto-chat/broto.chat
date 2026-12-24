import type { Approval } from '@broto/types'
import { useRef } from 'react'
import { useEstado } from '../../cliente/store'
import { t, useT } from '../../comum/i18n'
import { useFocus } from '../../ganchos/dom'
import { messageHour } from '../../primitivas/base'
import { Icon } from '../../primitivas/Icon'

const seenPending = new Set<string>()
export const rememberPending = (id: string) => seenPending.add(id)

function titleOf(approval: Approval) {
  return approval.ferramenta === 'cofre_pedir'
    ? t('chat.approval.vaultTitle', { nome: String(approval.argumentos.nome ?? '') })
    : approval.titulo
}

export function CartaoAprovacao({ ap }: { ap: Approval }) {
  const panel = useEstado((e) => e.painel)
  return (
    <ApprovalView
      ap={ap}
      agente={panel?.agentes.find((a) => a.id === ap.agenteId)?.nome}
      quem={panel?.membros.find((m) => m.id === ap.decididaPor)?.nome}
    />
  )
}

export function ApprovalView({
  ap,
  agente,
  quem: whoName,
}: {
  ap: Approval
  agente?: string | undefined
  quem?: string | undefined
}) {
  const { t } = useT()
  const title = useRef<HTMLElement>(null)
  useFocus(() => (seenPending.delete(ap.id) ? title.current : null), [ap.id])
  if (ap.estado === 'pending') return null
  const approved = ap.estado === 'approved'
  const who = ap.decididaPor ? (whoName ?? t('chat.approval.someone')) : null
  const when = ap.decididaEm ? messageHour(ap.decididaEm) : ''
  const state = approved ? t('chat.approval.approved') : t('chat.approval.declined')
  const trace = `${who ? t('chat.approval.traceBy', { estado: state, quem: who }) : t('chat.approval.traceByRule', { estado: state })}${when ? `, ${when}` : ''}`
  const detail = ap.ferramenta !== 'cofre_pedir' && Boolean(ap.resumo || ap.motivo)
  const idTitle = `apr-t-${ap.id}`
  return (
    <section className={`cartao-aprovacao ${ap.estado}`} aria-labelledby={idTitle}>
      <div className="cartao-aprovacao-topo">
        <span className="cartao-aprovacao-selo">
          <Icon nome={approved ? 'feito' : 'falhou'} tamanho={13} />
          {state}
        </span>
        {agente && (
          <span className="discreto pequeno">{t('chat.approval.requestFrom', { nome: agente })}</span>
        )}
      </div>
      <strong id={idTitle} ref={title} tabIndex={-1} className="cartao-aprovacao-titulo">
        {titleOf(ap)}
      </strong>
      <output className="cartao-aprovacao-rastro discreto pequeno">{trace}</output>
      {detail && (
        <details className="cartao-aprovacao-detalhe">
          <summary>{approved ? t('chat.approval.seeDone') : t('chat.approval.seeWouldDo')}</summary>
          {ap.resumo && <pre>{ap.resumo}</pre>}
          {ap.motivo && (
            <p className="discreto pequeno">{t('chat.approval.reason', { motivo: ap.motivo })}</p>
          )}
        </details>
      )}
    </section>
  )
}
