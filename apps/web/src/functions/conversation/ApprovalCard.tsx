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

export function CartaoAprovacao({ ap }: { ap: Approval }) {
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws)
  const { t } = useT()
  const conversation = ap.conversaId
  return (
    <ApprovalView
      ap={ap}
      agente={panel?.agentes.find((a) => a.id === ap.agenteId)?.nome}
      askAgain={
        ws && conversation
          ? () => void api.envia(ws, conversation, t('chat.approval.askAgainText', { titulo: titleOf(ap) }))
          : undefined
      }
      quem={panel?.membros.find((m) => m.id === ap.decididaPor)?.nome}
    />
  )
}

export function ApprovalView({
  ap,
  agente,
  quem: whoName,
  askAgain,
}: {
  ap: Approval
  agente?: string | undefined
  quem?: string | undefined
  askAgain?: (() => void) | undefined
}) {
  const { t } = useT()
  const [asked, setAsked] = useState(false)
  const [justDecided] = useState(() => seenPending.has(ap.id))
  const title = useRef<HTMLElement>(null)
  useFocus(() => (seenPending.delete(ap.id) ? title.current : null), [ap.id])
  if (ap.estado === 'pending') return null
  const approved = ap.estado === 'approved'
  const expired = ap.estado === 'expired'
  const question = ap.ferramenta === 'perguntar'
  const who = ap.decididaPor ? (whoName ?? t('chat.approval.someone')) : null
  const when = ap.decididaEm ? messageHour(ap.decididaEm) : ''
  const state = expired
    ? t('chat.approval.expired')
    : approved
      ? t(question ? 'chat.approval.answered' : 'chat.approval.approved')
      : t(question ? 'chat.approval.unanswered' : 'chat.approval.declined')
  const place =
    ap.decididaOnde === 'phone' || ap.decididaOnde === 'notch' || ap.decididaOnde === 'telegram'
      ? ` ${t(`chat.approval.place.${ap.decididaOnde}`)}`
      : ''
  const how = expired
    ? t('chat.approval.traceExpired')
    : who
      ? `${t('chat.approval.traceBy', { estado: state, quem: who })}${place}`
      : t('chat.approval.traceByRule', { estado: state })
  const trace = `${how}${when ? `, ${when}` : ''}`
  const detail = !expired && ap.ferramenta !== 'cofre_pedir' && Boolean(ap.resumo || ap.motivo)
  const idTitle = `apr-t-${ap.id}`
  return (
    <section
      className={`cartao-aprovacao ${ap.estado} ${justDecided ? 'recem-decidida' : ''}`}
      aria-labelledby={idTitle}
    >
      <div className="cartao-aprovacao-topo">
        <span className="cartao-aprovacao-selo">
          <Icon nome={expired ? 'relogio' : approved ? 'feito' : 'falhou'} tamanho={13} />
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
          {ap.resumo && <pre>{ap.resumo}</pre>}
          {ap.motivo && (
            <p className="discreto pequeno">{t('chat.approval.reason', { motivo: ap.motivo })}</p>
          )}
        </details>
      )}
    </section>
  )
}
