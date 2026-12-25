import type { InboxItem } from '@broto/types'
import { useCallback, useMemo, useState } from 'react'
import { api, decisionError } from '../../client/api'
import { go } from '../../client/route'
import { reload, useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { IN_INBOX } from '../../common/inboxCount'
import { InboxAction } from '../../common/OtherPlaceQuestions'
import { useAddressRollback } from '../../hooks/address'
import { useMedia } from '../../hooks/dom'
import { useEvent } from '../../hooks/event'
import { Broto } from '../../primitives/Broto'
import { initial } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { Approve } from './Inbox'
import { type GroupedItem, groupFailures } from './inboxGroup'
import { approvalOf, enterInBatch, phrase, typing, useInbox } from './items'
import { LoadingInbox } from './LoadingInbox'
import { Petals } from './Petals'
import { Preview } from './Preview'
import { ProblemActions } from './ProblemActions'
import { shownItem } from './shownItem'
import { has, timeShort } from './teamPackage'
import { useProblemPermissions } from './usePermissions'

const INBOX_FILTERS: [string, Key, (i: InboxItem) => boolean, boolean][] = [
  ['tudo', 'inbox.filter.all', () => true, true],
  ['voce', 'inbox.filter.waiting', (i) => i.pendente, true],
  ['mencoes', 'inbox.filter.mentions', (i) => i.tipo === 'mencao', true],
  ['diretas', 'inbox.filter.directs', (i) => i.tipo === 'direta', false],
  ['threads', 'inbox.filter.threads', (i) => i.tipo === 'thread', false],
  [
    'problemas',
    'inbox.filter.problems',
    (i) => i.tipo === 'falha' || i.tipo === 'servidor' || i.tipo === 'verificacao',
    true,
  ],
]

const DAY = 86_400_000

export function dayGroup(at: number, now = Date.now()): 'hoje' | 'ontem' | 'semana' | 'antes' {
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const ini = today.getTime()
  if (at >= ini) return 'hoje'
  if (at >= ini - DAY) return 'ontem'
  if (at >= ini - 6 * DAY) return 'semana'
  return 'antes'
}

const GROUPS = [
  ['inbox.group.today', ['hoje']],
  ['inbox.group.week', ['ontem', 'semana']],
  ['inbox.group.before', ['antes']],
] as const

const isProblem = (i: InboxItem) => i.tipo === 'falha' || i.tipo === 'servidor'

export function InboxPanel() {
  const { t, plural } = useT()
  const { ws, caixa, aprovacoes, vista, arquiva, abre } = useInbox()
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const [filter, setFilter] = useState('tudo')
  const [sel, setSel] = useState<string | null>(null)
  const [selecionando, setSelecionando] = useState(false)
  const [marked, setMarked] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [asked, setAsked] = useState<string | null>(null)
  const reveal = useCallback((el: HTMLLIElement | null) => el?.scrollIntoView({ block: 'center' }), [])
  useAddressRollback(({ busca }) => {
    const id = busca.get('request')
    if (!id) return false
    setAsked(`ap:${id}`)
    setSel(`ap:${id}`)
    return true
  })
  const wide = useMedia('(min-width: 64rem)')

  const { accounts, apps } = useProblemPermissions()

  const items = useMemo(() => {
    const f = INBOX_FILTERS.find(([k]) => k === filter)?.[2] ?? (() => true)
    return groupFailures((caixa?.itens ?? []).filter(IN_INBOX).filter(f), { accounts, apps })
  }, [caixa, filter, accounts, apps])

  const request = items.filter((i) => i.pendente)
  const rest = items.filter((i) => !i.pendente)
  const groups = GROUPS.map(([name, days]) => ({
    nome: name,
    itens: rest.filter((i) => (days as readonly string[]).includes(dayGroup(i.em))),
  })).filter((x) => x.itens.length)
  const order = [...request, ...groups.flatMap((x) => x.itens)]
  const open = wide ? shownItem(order, sel) : null
  if (open && open.chave !== sel) setSel(open.chave)

  const chosen = order.filter((i) => marked.includes(i.chave))
  const aprovaveis = chosen.filter((i) => i.pendente)
  const arquivaveis = chosen.filter((i) => !i.pendente)
  const clear = () => {
    setMarked([])
    setSelecionando(false)
    setError('')
  }
  const mark = (i: GroupedItem) => {
    if (!enterInBatch(i, approvalOf(i, aprovacoes))) return
    setSelecionando(true)
    setMarked((m) => (m.includes(i.chave) ? m.filter((x) => x !== i.chave) : [...m, i.chave]))
  }
  const decide = async (d: 'approved' | 'declined') => {
    setBusy(true)
    setError('')
    try {
      for (const i of aprovaveis) {
        const approval = approvalOf(i, aprovacoes)
        if (approval) await api.decide(ws, approval.id, d, false, { metodo: 'tap' }, approval.versao)
      }
      clear()
    } catch (e) {
      setError(decisionError(e, () => reload().catch(() => {})))
    } finally {
      setBusy(false)
    }
  }
  const archive = (i: GroupedItem) => {
    const n = order.indexOf(i)
    setSel(order[n + 1]?.chave ?? order[n - 1]?.chave ?? null)
    arquiva(i.chaves)
  }

  useEvent('janela', 'keydown', (e) => {
    if (typing(e)) return
    const i = order.findIndex((x) => x.chave === open?.chave)
    const current = order[i]
    if (['j', 'k', 'ArrowDown', 'ArrowUp'].includes(e.key))
      (document.activeElement as HTMLElement | null)?.blur()
    if (e.key === 'j' || e.key === 'ArrowDown') {
      e.preventDefault()
      setSel(order[Math.min(order.length - 1, i + 1)]?.chave ?? null)
    } else if (e.key === 'k' || e.key === 'ArrowUp') {
      e.preventDefault()
      setSel(order[Math.max(0, i - 1)]?.chave ?? null)
    } else if (e.key === 'Enter' && current && !(e.target as HTMLElement | null)?.closest?.('button, a'))
      abre(current)
    else if (e.key === 'e' && current && !current.pendente) archive(current)
    else if (e.key === 'x' && current) mark(current)
    else if (e.key === 'Escape') clear()
  })

  if (!caixa) return <LoadingInbox />

  const all = caixa.itens.filter(IN_INBOX)
  const waiting = all.filter((i) => i.pendente).length
  const agentOf = (i: InboxItem) => agents.find((a) => a.id === i.agenteId)

  const avatar = (i: InboxItem, size: number) => {
    const agentEntry = agentOf(i)
    return agentEntry ? (
      <Broto
        cor={agentEntry.cor}
        estado={agentEntry.estado}
        expressao={agentEntry.expressao}
        agenteId={agentEntry.id}
        tamanho={size}
      />
    ) : (
      <span className="avatar-pessoa">{initial(i.autor)}</span>
    )
  }

  const line = (i: GroupedItem) => {
    const approval = approvalOf(i, aprovacoes)
    const fresh = !i.pendente && i.em > vista
    const can = enterInBatch(i, approval)
    const sub = i.pendente
      ? [
          `${i.autor} ${phrase(i, approval)}`,
          selecionando && approval ? t(`inbox.risk.${approval.risco}`) : '',
          selecionando && !can ? t('inbox.select.notInBatch') : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : i.texto
    return (
      <li
        key={i.chave}
        ref={asked === i.chave ? reveal : undefined}
        className={`cxa-linha ${open?.chave === i.chave ? 'sel' : ''} ${i.pendente ? 'pede' : ''} ${fresh ? 'novo' : ''}`}
      >
        {selecionando && (
          <button
            type="button"
            className="cxa-marca"
            aria-pressed={marked.includes(i.chave)}
            aria-label={t('inbox.select.choose', { titulo: i.titulo })}
            disabled={!can}
            onClick={() => mark(i)}
          >
            <span aria-hidden="true">{marked.includes(i.chave) && <Icon nome="ok" tamanho={11} />}</span>
          </button>
        )}
        <button
          type="button"
          className="cxa-abre"
          aria-current={open?.chave === i.chave ? 'true' : undefined}
          onClick={() => (wide ? setSel(i.chave) : abre(i))}
        >
          <span className="cxa-avatar">{avatar(i, 40)}</span>
          <span className="cxa-textos">
            <span className="cxa-titulo">
              {isProblem(i) && (
                <span className="cxa-perigo">
                  <Icon nome="aviso" tamanho={14} />
                </span>
              )}
              <span>
                {i.titulo}
                {i.vezes > 1 ? ` ×${i.vezes}` : ''}
              </span>
            </span>
            {sub && <span className="cxa-sub">{sub}</span>}
          </span>
          <span className="cxa-quando">
            {timeShort(i.em)}
            {fresh && <span className="cxa-ponto" role="img" aria-label={t('inbox.unread.label')} />}
          </span>
        </button>
      </li>
    )
  }

  const card = (i: GroupedItem) => {
    const approval = approvalOf(i, aprovacoes)
    return (
      <li
        key={i.chave}
        ref={asked === i.chave ? reveal : undefined}
        className={`cxa-pedido ${approval ? 'aprovar' : ''} ${asked === i.chave ? 'sel' : ''}`}
      >
        <div className="cxa-pedido-quem">
          {avatar(i, 24)}
          <strong>{i.autor}</strong>
          <span>{phrase(i, approval)}</span>
          <time>{has(i.em)}</time>
        </div>
        <button type="button" className="cxa-pedido-texto" onClick={() => abre(i)}>
          <span className="cxa-pedido-titulo">{i.titulo}</span>
          {approval && approval.ferramenta !== 'perguntar' && (
            <span className="cxa-pedido-sub">{i.texto}</span>
          )}
        </button>
        {i.acao && <InboxAction acao={i.acao} />}
        {approval && approval.ferramenta !== 'perguntar' && approval.ferramenta !== 'pedir_ajuda_na_tela' ? (
          <Approve id={approval.id} sempre />
        ) : i.acao ? null : (
          <button type="button" className="cxa-botao neutro" onClick={() => abre(i)}>
            {i.tipo === 'proposta'
              ? t('inbox.seeProposal')
              : i.tipo === 'pergunta' || i.tipo === 'enquete' || approval
                ? t('inbox.reply')
                : t('inbox.review')}
          </button>
        )}
      </li>
    )
  }

  const news = (i: GroupedItem) => (
    <li key={i.chave} className="cxa-novidade">
      <button type="button" onClick={() => abre(i)}>
        {avatar(i, 40)}
        <span className="cxa-textos">
          <span className="cxa-novidade-topo">
            <span className="cxa-titulo">
              <span>{i.titulo}</span>
            </span>
            <time>{has(i.em)}</time>
          </span>
          <span className="cxa-sub">
            {isProblem(i) && (
              <span className="cxa-perigo">
                <Icon nome="aviso" tamanho={14} />
              </span>
            )}
            <span>{i.texto}</span>
          </span>
        </span>
      </button>
      <ProblemActions item={i} />
    </li>
  )

  const archiveRest = rest.length > 0 && (
    <button
      type="button"
      className="cxa-botao fantasma cxa-arquiva-resto"
      onClick={() => arquiva(rest.flatMap((i) => i.chaves))}
    >
      <Icon nome="arquivar" tamanho={16} />
      {t('inbox.archiveRest')}
    </button>
  )

  return (
    <div className="cxa">
      <header className="cxa-topo">
        <h1>{t('inbox.title')}</h1>
        <nav className="cxa-filtros" aria-label={t('inbox.filter.label')}>
          {INBOX_FILTERS.map(([k, label, f, always]) => {
            const n = all.filter(f).length
            if (!always && !n && filter !== k) return null
            return (
              <button
                key={k}
                type="button"
                className={filter === k ? 'sel' : ''}
                aria-pressed={filter === k}
                onClick={() => {
                  setFilter(k)
                  setSel(null)
                }}
              >
                {t(label)}
                {k !== 'tudo' && <span className={k === 'voce' && n ? 'pede' : ''}>{n}</span>}
              </button>
            )
          })}
        </nav>
        {waiting > 0 && <p className="cxa-esperam">{plural('inbox.waitingCount', waiting)}</p>}
        <span className="cxa-estica" />
        {!selecionando && order.length > 0 && (
          <button
            type="button"
            className="cxa-botao texto cxa-escolher"
            onClick={() => setSelecionando(true)}
          >
            {t('inbox.select.start')}
          </button>
        )}
        {archiveRest}
      </header>
      {items.length === 0 ? (
        <div className="cxa-vazio">
          <Petals />
          <div>
            <Broto cor="ouro" estado="idle" tamanho={132} seguir interativo />
            <h2>{t('inbox.allCaughtUp')}</h2>
            <p>{filter === 'tudo' ? t('inbox.empty.all') : t('inbox.empty.filtered')}</p>
            <button
              type="button"
              className="cxa-botao neutro"
              onClick={() => go(`/w/${ws}/trabalho/operacao`)}
            >
              {t('inbox.empty.see')}
            </button>
          </div>
        </div>
      ) : wide ? (
        <div className="cxa-paineis">
          <div className="cxa-lista">
            {selecionando && (
              <div className="cxa-lote" role="toolbar" aria-label={t('inbox.select.toolbar')}>
                <span>{plural('inbox.select.count', chosen.length)}</span>
                <button type="button" className="cxa-botao fantasma" onClick={clear}>
                  {t('inbox.select.clear')}
                </button>
                {arquivaveis.length > 0 && (
                  <button
                    type="button"
                    className="cxa-botao fantasma"
                    onClick={() => {
                      arquiva(arquivaveis.flatMap((i) => i.chaves))
                      clear()
                    }}
                  >
                    {t('inbox.archive')}
                  </button>
                )}
                {aprovaveis.length > 0 && (
                  <>
                    <button
                      type="button"
                      className="cxa-botao fantasma"
                      disabled={busy}
                      onClick={() => decide('declined')}
                    >
                      {t('inbox.decline')}
                    </button>
                    <button
                      type="button"
                      className="cxa-botao principal"
                      disabled={busy}
                      onClick={() => decide('approved')}
                    >
                      {t('inbox.select.approve', { n: aprovaveis.length })}
                    </button>
                  </>
                )}
              </div>
            )}
            {error && (
              <p className="erro-texto pequeno" role="alert">
                {error}
              </p>
            )}
            {request.length > 0 && (
              <section aria-label={t('inbox.filter.waiting')}>
                <p className="cxa-grupo pede">{t('inbox.group.waiting', { n: request.length })}</p>
                <ul>{request.map(line)}</ul>
              </section>
            )}
            {groups.map((g) => (
              <section key={g.nome} aria-label={t(g.nome)}>
                <p className="cxa-grupo">{t(g.nome)}</p>
                <ul>{g.itens.map(line)}</ul>
              </section>
            ))}
          </div>
          {open && (
            <Preview
              item={open}
              selecionando={selecionando}
              abre={() => abre(open)}
              arquiva={() => archive(open)}
            />
          )}
        </div>
      ) : (
        <div className="cxa-celular">
          {request.length > 0 && (
            <section aria-label={t('inbox.filter.waiting')}>
              <p className="cxa-grupo">{t('inbox.phone.waiting')}</p>
              <ul className="cxa-pedidos">{request.map(card)}</ul>
            </section>
          )}
          {rest.length > 0 && (
            <section aria-label={t('inbox.phone.news')}>
              <p className="cxa-grupo">{t('inbox.phone.news')}</p>
              <ul>{rest.map(news)}</ul>
              {archiveRest}
            </section>
          )}
        </div>
      )}
    </div>
  )
}
