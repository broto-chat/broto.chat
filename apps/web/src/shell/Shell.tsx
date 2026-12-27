import { useState } from 'react'
import { go, matches, routeFromHash } from '../client/route'
import { useAppState } from '../client/store'
import { useT } from '../common/i18n'
import { newDeliveries, requestYou, unseen } from '../common/inboxCount'
import { FUNCTIONS } from '../functions/index'
import { useRouteFromHash } from '../hooks/address'
import { useSendToApp } from '../hooks/bridge'
import { useMedia } from '../hooks/dom'
import { useEvent } from '../hooks/event'
import { usePreference } from '../hooks/preference'
import { initial } from '../primitives/base'
import { Icon } from '../primitives/Icon'
import { useWorkspaceAccent } from '../primitives/workspaceAccent'
import { FullDisk } from './FullDisk'
import { LateralList } from './List'
import { MachinePermission } from './MachinePermission'
import { RangeWithoutConnection } from './RangeWithoutConnection'
import { RangeWithoutHttps } from './RangeWithoutHttps'
import { findRoute, orderRoutes, pageOf } from './routes'
import { Search } from './Search'
import { Shortcuts } from './Shortcuts'
import { SIDEBAR_PAGES } from './searchPages'

const ROUTES = orderRoutes(FUNCTIONS)
const RANGES = FUNCTIONS.flatMap((f) => f.faixas ?? []).map((Range, i) => ({
  chave: `faixa-${i}`,
  Faixa: Range,
}))
const BACKGROUND = FUNCTIONS.flatMap((f) => f.fundo ?? []).map((Backdrop, i) => ({
  chave: `fundo-${i}`,
  Fundo: Backdrop,
}))
const IN_SHELL = FUNCTIONS.flatMap((f) => (f.useNaCasca ? [f.useNaCasca] : []))

const computerApp = () => (window as unknown as { brotoApp?: { marca(n: number): void } }).brotoApp

export function Shell({ path }: { path: string }) {
  const { t, plural } = useT()
  const panel = useAppState((e) => e.painel)
  const account = useAppState((e) => e.conta)
  const runs = useAppState((e) => e.execucoes)
  const inbox = useAppState((e) => e.caixa)
  const pendingApprovals = useAppState((e) => e.painel?.aprovacoes.length ?? 0)
  const request = requestYou(inbox, pendingApprovals)
  const newInbox = unseen(inbox) > request
  const newLibrary = newDeliveries(inbox)
  const ws0 = panel?.workspace.id ?? ''
  useWorkspaceAccent(panel?.workspace.ajustes.cor)
  const [compactChosen, setCompact] = usePreference('lista-compacta', false)
  const compact = !useMedia('(max-width: 63.99rem)') && compactChosen
  const [openPanel, setOpenPanel] = usePreference('painel-detalhes', false)
  useSendToApp(request, (n) => computerApp()?.marca(n))
  useEvent('janela', 'broto:ir', (e) => go(`/w/${ws0}/${(e as CustomEvent<string>).detail}`), {
    ligado: Boolean(ws0),
  })
  useEvent('janela', 'broto:atalhos', () => setShortcuts(true))
  useRouteFromHash(ws0, Boolean(ws0 && routeFromHash), go)
  const [shortcuts, setShortcuts] = useState(false)
  const [search, setSearch] = useState(false)
  const [phoneList, setPhoneList] = useState(false)
  const [menuAccount, setMenuAccount] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)

  const base = `/w/${ws0}`
  const route = path.slice(base.length) || '/'
  const openConversation = (matches('/c/:id', route) ?? matches('/c/:id/t/:thread', route))?.id ?? null

  useEvent('janela', 'keydown', (e) => {
    const mod = e.metaKey || e.ctrlKey
    const k = e.key.toLowerCase()
    if (mod && k === 'k') {
      e.preventDefault()
      setSearch(true)
    } else if (mod && k === '/') {
      e.preventDefault()
      setShortcuts((v) => !v)
    } else if (mod && e.shiftKey && k === 'a') {
      e.preventDefault()
      if (ws0) go(`/w/${ws0}/team`)
    } else if (mod && e.shiftKey && k === 'n') {
      e.preventDefault()
      if (ws0) go(`/w/${ws0}/new`)
    } else if (mod && k === 'b') {
      e.preventDefault()
      setCompact((v) => !v)
    } else if (mod && k === '.') {
      e.preventDefault()
      setOpenPanel((v) => !v)
    }
  })

  for (const use of IN_SHELL) use()
  if (!panel || !account?.pessoa) return null
  const ws = panel.workspace.id
  const ir = (c: string) => {
    setPhoneList(false)
    go(base + c)
  }
  const newAgent = (model?: string) => ir(model ? `/new/${model}` : '/new')

  const screen = (() => {
    const p = matches('/store', route) ?? matches('/store/:aba', route)
    if (p) {
      const destination =
        p.aba === 'skills' ? '/library/skills' : p.aba === 'apps' ? '/settings/apps' : '/new'
      setTimeout(() => go(base + destination, true))
      return null
    }
    const found = findRoute(ROUTES, route, matches)
    return found
      ? found.rota.tela(found.p, {
          painelAberto: openPanel,
          alternaPainel: () => setOpenPanel((v) => !v),
          novoAgente: () => newAgent(),
        })
      : null
  })()

  const page = pageOf(FUNCTIONS, route)
  const running = Object.values(runs).some((x) => x.estado === 'running' || x.estado === 'queued')
  const extra: Record<string, { pede?: number; vivo?: boolean }> = {
    caixa: { pede: request, vivo: newInbox },
    biblioteca: { vivo: newLibrary },
  }
  const pages = SIDEBAR_PAGES.map((p) => ({
    chave: p.chave,
    icone: p.icon,
    rotulo: t(p.label),
    rota: p.route,
    ...extra[p.chave],
  })).map((p) => ({
    ...p,
    ativo: (p.chave === page || (p.chave === 'equipe' && page === 'agentes')) && !phoneList,
  }))

  return (
    <div className={`app pagina-${page} ${compact ? 'compacta' : ''} ${phoneList ? 'lista-celular' : ''}`}>
      <nav className="app-trilho so-celular" aria-label={t('shell.rail.pages')}>
        <RailItem
          icon="conversa"
          label={t('shell.rail.chats')}
          active={page === 'conversa' || phoneList}
          onClick={() => {
            setMoreOpen(false)
            setPhoneList((v) => !v)
          }}
        />
        <RailItem
          icon="caixa"
          label={t('shell.rail.inbox')}
          title={t('shell.rail.inboxTitle')}
          active={page === 'caixa' && !phoneList}
          counter={request}
          live={newInbox}
          onClick={() => ir('/inbox')}
        />
        <RailItem
          icon="tarefas"
          label={t('shell.rail.work')}
          title={t('shell.rail.workTitle')}
          active={page === 'trabalho' && !phoneList}
          live={running}
          onClick={() => ir('/work')}
        />
        <button
          type="button"
          className={`trilho-item trilho-mais ${moreOpen ? 'ativo' : ''}`}
          aria-label={t('shell.rail.morePages')}
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((v) => !v)}
        >
          <Icon name="pontos" size={19} />
          <span className="trilho-rotulo">{t('shell.rail.more')}</span>
          {newLibrary && <span className="trilho-vivo" />}
        </button>
      </nav>
      {moreOpen && (
        // biome-ignore lint/a11y/noStaticElementInteractions: tapping outside closes; Esc too
        <div
          className="fundo-transparente"
          onClick={() => setMoreOpen(false)}
          onKeyDown={(e) => e.key === 'Escape' && setMoreOpen(false)}
        >
          <nav className="menu-mais" aria-label={t('shell.rail.morePages')}>
            {(
              [
                ['inicio', t('shell.rail.home'), ''],
                ['pessoas', t('shell.rail.team'), '/team'],
                ['mic', t('meetings.title'), '/meetings'],
                ['biblioteca', t('shell.rail.library'), '/library'],
                ['ajustes', t('shell.rail.settings'), '/settings'],
                ['pessoas', t('shell.account.yours'), '/settings/account'],
              ] as const
            ).map(([icon, label, route]) => (
              <button
                key={icon + route}
                type="button"
                onClick={() => {
                  setMoreOpen(false)
                  ir(route)
                }}
              >
                {route === '/settings/account' ? (
                  <span className="avatar-pessoa pequeno">{initial(account.pessoa?.nome ?? '')}</span>
                ) : (
                  <Icon name={icon} size={20} />
                )}
                {label}
              </button>
            ))}
          </nav>
        </div>
      )}

      <LateralList
        compact={compact}
        openConversation={openConversation}
        pages={pages}
        onGo={ir}
        onSearch={() => setSearch(true)}
        onNewAgent={() => newAgent()}
        onToggleCompact={() => setCompact((v) => !v)}
        onShortcuts={() => setShortcuts(true)}
      />

      <div className="app-cartao">
        <main className="app-conteudo">
          <RangeWithoutConnection />
          <RangeWithoutHttps />
          {RANGES.map(({ chave, Faixa }) => (
            <Faixa key={chave} route={route} />
          ))}
          {screen}
        </main>
      </div>

      {BACKGROUND.map(({ chave, Fundo }) => (
        <Fundo key={chave} />
      ))}
      <FullDisk />
      <MachinePermission />
      {search && <Search onClose={() => setSearch(false)} />}
      {shortcuts && <Shortcuts onClose={() => setShortcuts(false)} />}
    </div>
  )
}

function RailItem({
  icon,
  label,
  active,
  counter,
  live,
  onClick,
  so,
  title,
}: {
  icon: string
  label: string
  title?: string
  active: boolean
  counter?: number
  live?: boolean
  onClick: () => void
  so?: 'largo'
}) {
  return (
    <button
      type="button"
      className={`trilho-item ${active ? 'ativo' : ''} ${so === 'largo' ? 'so-largo' : ''}`}
      aria-label={title ?? label}
      aria-current={active ? 'page' : undefined}
      data-dica={title ?? label}
      onClick={onClick}
    >
      <Icon name={icon} size={19} />
      <span className="trilho-rotulo">{label}</span>
      {counter ? <span className="contador">{counter > 99 ? '99+' : counter}</span> : null}
      {live && !counter ? <span className="trilho-vivo" /> : null}
    </button>
  )
}
