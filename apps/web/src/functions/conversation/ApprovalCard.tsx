import type { Approval } from '@broto/types'
import { useRef, useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { t, useT } from '../../common/i18n'
import { useFocus } from '../../hooks/dom'
import { messageHour } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'

const seenPending = new Set<string>()
export const rememberPending = (id: string) => seenPending.add(id)

function titleOf(approval: Approval) {
  return approval.ferramenta === 'cofre_pedir'
    ? t('chat.approval.vaultTitle', { nome: String(approval.argumentos.nome ?? '') })
    : approval.titulo
}

export function CartaoAprovacao({ approval }: { approval: Approval }) {
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws)
  const { t } = useT()
  const conversation = approval.conversaId
  return (
    <ApprovalView
      approval={approval}
      agent={panel?.agentes.find((a) => a.id === approval.agenteId)?.nome}
      askAgain={
        ws && conversation
          ? () =>
              void api.envia(ws, conversation, t('chat.approval.askAgainText', { titulo: titleOf(approval) }))
          : undefined
      }
      who={panel?.membros.find((m) => m.id === approval.decididaPor)?.nome}
    />
  )
}

export function ApprovalView({
  approval,
  agent,
  who: whoName,
  askAgain,
}: {
  approval: Approval
  agent?: string | undefined
  who?: string | undefined
  askAgain?: (() => void) | undefined
}) {
  const { t } = useT()
  const [asked, setAsked] = useState(false)
  const [justDecided] = useState(() => seenPending.has(approval.id))
  const title = useRef<HTMLElement>(null)
  useFocus(() => (seenPending.delete(approval.id) ? title.current : null), [approval.id])
  if (approval.estado === 'pending') return null
  const approved = approval.estado === 'approved'
  const expired = approval.estado === 'expired'
  const question = approval.ferramenta === 'ask'
  const who = approval.decididaPor ? (whoName ?? t('chat.approval.someone')) : null
  const when = approval.decididaEm ? messageHour(approval.decididaEm) : ''
  const state = expired
    ? t('chat.approval.expired')
    : approved
      ? t(question ? 'chat.approval.answered' : 'chat.approval.approved')
      : t(question ? 'chat.approval.unanswered' : 'chat.approval.declined')
  const place =
    approval.decididaOnde === 'phone' ||
    approval.decididaOnde === 'notch' ||
    approval.decididaOnde === 'telegram'
      ? ` ${t(`chat.approval.place.${approval.decididaOnde}`)}`
      : ''
  const how = expired
    ? t('chat.approval.traceExpired')
    : who
      ? `${t('chat.approval.traceBy', { estado: state, quem: who })}${place}`
      : t('chat.approval.traceByRule', { estado: state })
  const trace = `${how}${when ? `, ${when}` : ''}`
  const detail =
    !expired && approval.ferramenta !== 'cofre_pedir' && Boolean(approval.resumo || approval.motivo)
  const idTitle = `apr-t-${approval.id}`
  return (
    <section
      className={`cartao-aprovacao ${approval.estado} ${justDecided ? 'recem-decidida' : ''}`}
      aria-labelledby={idTitle}
    >
      <div className="cartao-aprovacao-topo">
        <span className="cartao-aprovacao-selo">
          <Icon name={expired ? 'relogio' : approved ? 'feito' : 'falhou'} size={13} />
          {state}
        </span>
        {agent && <span className="discreto pequeno">{t('chat.approval.requestFrom', { nome: agent })}</span>}
      </div>
      <strong id={idTitle} ref={title} tabIndex={-1} className="cartao-aprovacao-titulo">
        {titleOf(approval)}
      </strong>
      <output className="cartao-aprovacao-rastro discreto pequeno">{trace}</output>
      {expired && askAgain && (
        <button
          type="button"
          className="link-botao cartao-aprovacao-detalhe"
          disabled={asked}
          onClick={() => {
            setAsked(true)
            askAgain()
          }}
        >
          {t(asked ? 'chat.approval.askedAgain' : 'chat.approval.askAgain')}
        </button>
      )}
      {detail && (
        <details className="cartao-aprovacao-detalhe">
          <summary>{approved ? t('chat.approval.seeDone') : t('chat.approval.seeWouldDo')}</summary>
          {approval.resumo && <pre>{approval.resumo}</pre>}
          {approval.motivo && (
            <p className="discreto pequeno">{t('chat.approval.reason', { motivo: approval.motivo })}</p>
          )}
        </details>
      )}
    </section>
  )
}
