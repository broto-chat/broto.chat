import type { InboxItem } from '@broto/types'
import { useState } from 'react'
import { api } from '../client/api'
import { go } from '../client/route'
import { reloadInbox, useAppState } from '../client/store'
import { Button } from '../primitives/base'
import { missFor } from '../primitives/missFor'
import { useT } from './i18n'

export function InboxAction({ action: acao }: { action: NonNullable<InboxItem['acao']> }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [marked, setMarked] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const does = async (f: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await f()
      reloadInbox()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const reply = (i: number) =>
    acao.tipo === 'escolhas'
      ? does(() => api.escolhe(ws, acao.mensagemId, i))
      : acao.multipla
        ? setMarked((m) => (m.includes(i) ? m.filter((x) => x !== i) : [...m, i]))
        : does(() => api.vota(ws, acao.mensagemId, [i]))
  return (
    <div className="caixa-acao">
      <div className="caixa-opcoes">
        {acao.opcoes.map((o, i) => (
          <button
            key={o}
            type="button"
            className={`pilula caixa-opcao ${marked.includes(i) ? 'sel' : ''}`}
            aria-pressed={acao.tipo === 'enquete' && acao.multipla ? marked.includes(i) : undefined}
            disabled={busy}
            onClick={() => reply(i)}
          >
            {acao.tipo === 'escolhas' && <span className="escolha-numero">{i + 1}</span>}
            {o}
          </button>
        ))}
        {acao.tipo === 'enquete' && acao.multipla && (
          <Button
            pequeno
            tipo="principal"
            disabled={busy || !marked.length}
            onClick={() => does(() => api.vota(ws, acao.mensagemId, marked))}
          >
            {t('common.inboxAction.vote')}
          </Button>
        )}
      </div>
      {acao.tipo === 'enquete' && (
        <span className="discreto pequeno">
          {t('common.inboxAction.closesIn', { time: missFor(acao.fechaEm) })}
        </span>
      )}
      {error && (
        <span className="erro-texto pequeno" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

export function OtherPlaceQuestions({
  agentId,
  conversationId,
}: {
  agentId: string
  conversationId: string
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const items = (useAppState((e) => e.caixa?.itens) ?? []).filter(
    (i) =>
      i.pendente &&
      i.acao &&
      i.agenteId === agentId &&
      !(i.alvo.tela === 'conversa' && i.alvo.conversaId === conversationId),
  )
  if (!items.length) return null
  return (
    <section className="precisa-fora" aria-label={t('common.inboxAction.elsewhere')}>
      {items.map((i) => (
        <div key={i.chave} className="caixa-fora">
          <header className="precisa-topo">
            <span className="precisa-ponto" />
            <strong>{t('chat.needs.label')}</strong>
            <span>
              {i.autor}{' '}
              {i.onde ? t('common.inboxAction.waitsIn', { where: i.onde }) : t('common.inboxAction.waits')}
            </span>
          </header>
          <h2 className="precisa-titulo">{i.titulo}</h2>
          {i.acao && <InboxAction action={i.acao} />}
          {i.alvo.tela === 'conversa' && (
            <button
              type="button"
              className="link-botao pequeno"
              onClick={() => {
                const a = i.alvo
                if (a.tela === 'conversa')
                  go(`/w/${ws}/c/${a.conversaId}${a.threadId ? `/t/${a.threadId}` : ''}`)
              }}
            >
              {t('common.inboxAction.openWhere')}
            </button>
          )}
        </div>
      ))}
    </section>
  )
}
