import type { InboxItem } from '@broto/types'
import { useState } from 'react'
import type { RollbackSummary as Resumo, SummaryItem } from '../../client/api'
import { type Key as ChaveI18n, t, useT } from '../../common/i18n'
import { when } from '../../primitives/base'
import { Icon, type IconName } from '../../primitives/Icon'

const BY_GROUP = 3

const GROUPS = [
  { chave: 'esperando', rotulo: 'chat.away.waiting', icone: 'relogio' },
  { chave: 'falhou', rotulo: 'chat.away.failed', icone: 'falhou' },
  { chave: 'feito', rotulo: 'chat.away.done', icone: 'feito' },
] as const satisfies readonly { chave: string; rotulo: ChaveI18n; icone: IconName }[]

type Key = (typeof GROUPS)[number]['chave']

export function split(summary: Resumo) {
  const waiting = summary.grupos.esperando
  const approvals = waiting.filter((i) => i.tipo === 'aprovacao').length
  const list: Record<Key, SummaryItem[]> = {
    esperando: waiting.filter((i) => i.tipo !== 'aprovacao'),
    falhou: summary.grupos.falhou,
    feito: summary.grupos.feito,
  }
  return { lista: list, aprovacoes: approvals }
}

export function inboxLabel(list: Record<Key, SummaryItem[]>, doneOpen: boolean) {
  if (!doneOpen && list.feito.length > 0) return t('chat.away.seeAll')
  const leftover = GROUPS.reduce((n, g) => n + Math.max(0, list[g.chave].length - BY_GROUP), 0)
  return leftover > 0 ? t('chat.away.more', { n: leftover }) : t('chat.away.seeAll')
}

export function rollbackSummaryViewAnnouncement(summary: Resumo) {
  const n = summary.total
  const esp = summary.grupos.esperando.length
  const base = t(n === 1 ? 'chat.away.announce.one' : 'chat.away.announce.other', { n })
  return `${base}${esp ? t('chat.away.announceWaiting', { n: esp }) : ''}`
}

export function device(save: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  const current = save.getItem('broto:dispositivo')
  if (current && /^[\w-]{8,64}$/.test(current)) return current
  const fresh = crypto.randomUUID()
  save.setItem('broto:dispositivo', fresh)
  return fresh
}

export function outsideTime(ms: number) {
  const min = Math.max(1, Math.round(ms / 60_000))
  if (min < 60) return `${min} min`
  const h = Math.round(min / 60)
  if (h < 48) return `${h} h`
  const days = Math.round(h / 24)
  return t(days === 1 ? 'chat.away.days.one' : 'chat.away.days.other', { n: days })
}

export function RollbackSummaryView({
  resumo,
  aoAbrir,
  aoVerCaixa,
  aoDispensar,
}: {
  resumo: Resumo
  aoAbrir: (i: SummaryItem) => void
  aoVerCaixa: () => void
  aoDispensar: () => void
}) {
  const { t, plural } = useT()
  const [open, setOpen] = useState(true)
  const [doneOpen, setDoneOpen] = useState(false)
  if (!resumo.mostrar || resumo.total === 0) return null
  const { lista, aprovacoes } = split(resumo)
  return (
    <section
      className={`pilha-cartao resumo-volta${aprovacoes > 0 ? ' com-pedido' : ''}`}
      aria-label={t('chat.away.title')}
    >
      <p className="so-leitor" role="status" aria-live="polite">
        {rollbackSummaryViewAnnouncement(resumo)}
      </p>
      <div className="resumo-volta-topo">
        <button type="button" className="pilha-topo" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <Icon nome="historico" tamanho={14} />
          <strong>{t('chat.away.title')}</strong>
          <span className="discreto pequeno">
            {outsideTime(resumo.fora)} · {plural('chat.away.news', resumo.total)}
          </span>
          <span className="espaco" />
          <Icon nome={open ? 'baixo' : 'cima'} tamanho={14} />
        </button>
        <button
          type="button"
          className="botao-icone"
          aria-label={t('chat.away.dismissLabel')}
          title={t('chat.away.dismiss')}
          onClick={aoDispensar}
        >
          <Icon nome="x" tamanho={14} />
        </button>
      </div>
      {open && (
        <>
          {GROUPS.map((g) => {
            const items = lista[g.chave]
            const below = g.chave === 'esperando' ? aprovacoes : 0
            const account = items.length + below
            if (!account) return null
            const collapse = g.chave === 'feito'
            const show = !collapse || doneOpen
            const label = (
              <>
                <Icon nome={g.icone} tamanho={13} className={`resumo-volta-icone ${g.chave}`} />
                <strong>{t(g.rotulo)}</strong>
                <span className="discreto pequeno">
                  {account}
                  {below > 0 &&
                    (items.length
                      ? ` · ${t('chat.away.inRequests', { n: below })}`
                      : ` · ${t('chat.away.inRequestsOnly')}`)}
                </span>
              </>
            )
            return (
              <div key={g.chave}>
                {collapse ? (
                  <button
                    type="button"
                    className="pilha-linha resumo-volta-grupo"
                    aria-expanded={doneOpen}
                    onClick={() => setDoneOpen((v) => !v)}
                  >
                    {label}
                    <span className="espaco" />
                    <Icon nome={doneOpen ? 'baixo' : 'cima'} tamanho={13} />
                  </button>
                ) : (
                  <p className="pilha-linha">{label}</p>
                )}
                {show && items.length > 0 && (
                  <ul className="resumo-volta-itens">
                    {items.slice(0, BY_GROUP).map((i) => (
                      <li key={i.chave}>
                        <button
                          type="button"
                          className="pilha-linha resumo-volta-item"
                          onClick={() => aoAbrir(i)}
                        >
                          <span className="pilha-texto">{i.titulo}</span>
                          <span className="discreto pequeno">
                            {i.autor} · {when(i.em)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
          <p className="pilha-linha">
            <button type="button" className="link-botao pequeno" onClick={aoVerCaixa}>
              {inboxLabel(lista, doneOpen)}
            </button>
          </p>
        </>
      )}
    </section>
  )
}

export const destinationOf = (ws: string, target: InboxItem['alvo'] | undefined) => {
  if (!target || target.tela === 'aprovar') return `/w/${ws}`
  if (target.tela === 'conversa')
    return `/w/${ws}/c/${target.conversaId}${target.threadId ? `/t/${target.threadId}` : ''}`
  if (target.tela === 'tarefa') return `/w/${ws}/trabalho`
  if (target.tela === 'entrega') return `/w/${ws}/biblioteca/arquivos`
  if (target.tela === 'servidor') return `/w/${ws}/ajustes/servidor`
  if (target.tela === 'operacao') return `/w/${ws}/trabalho/operacao`
  return `/w/${ws}/biblioteca/wiki/${target.paginaId}`
}
