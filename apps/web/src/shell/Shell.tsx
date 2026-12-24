import { useState } from 'react'
import { go, matches, routeFromHash } from '../client/route'
import { useEstado } from '../client/store'
import { useT } from '../common/i18n'
import { newDeliveries, requestYou, unseen } from '../common/inboxCount'
import { FUNCTIONS } from '../functions/index'
import { useRouteFromHash } from '../hooks/address'
import { useSendToApp } from '../hooks/bridge'
import { useEvent } from '../hooks/event'
import { usePreference } from '../hooks/preference'
import { initial } from '../primitives/base'
import { Icon, type IconName } from '../primitives/Icon'
import { useWorkspaceAccent } from '../primitives/workspaceAccent'
import { FullDisk } from './FullDisk'
import { LateralList, type MainMenuItem } from './List'
import { RangeWithoutConnection } from './RangeWithoutConnection'
import { RangeWithoutHttps } from './RangeWithoutHttps'
import { findRoute, orderRoutes, pageOf } from './routes'
import { Search } from './Search'
import { Shortcuts } from './Shortcuts'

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

export function Shell({ caminho }: { caminho: string }) {
  const { t, plural } = useT()
  const panel = useEstado((e) => e.painel)
  const account = useEstado((e) => e.conta)
  const runs = useEstado((e) => e.execucoes)
  const inbox = useEstado((e) => e.caixa)
  const pendingApprovals = useEstado((e) => e.painel?.aprovacoes.length ?? 0)
  const request = requestYou(inbox, pendingApprovals)
  const newInbox = unseen(inbox) > request
  const newLibrary = newDeliveries(inbox)
  const ws0 = panel?.workspace.id ?? ''
  useWorkspaceAccent(panel?.workspace.ajustes.cor)
  const [compact, setCompact] = usePreference('lista-compacta', false)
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
  const route = caminho.slice(base.length) || '/'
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
      if (ws0) go(`/w/${ws0}/equipe`)
    } else if (mod && e.shiftKey && k === 'n') {
      e.preventDefault()
      if (ws0) go(`/w/${ws0}/novo`)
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
  const newAgent = (model?: string) => ir(model ? `/novo/${model}` : '/novo')

  const screen = (() => {
    const p = matches('/loja', route) ?? matches('/loja/:aba', route)
    if (p) {
      const destination =
        p.aba === 'habilidades' ? '/biblioteca/habilidades' : p.aba === 'apps' ? '/ajustes/apps' : '/novo'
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
  const menuItems: Omit<MainMenuItem, 'ativo'>[] = [
    { chave: 'inicio', icone: 'inicio', rotulo: t('shell.rail.home'), rota: '' },
    {
      chave: 'caixa',
      icone: 'caixa',
      rotulo: t('shell.rail.inbox'),
      rota: '/caixa',
      pede: request,
      vivo: newInbox,
    },
    { chave: 'trabalho', icone: 'tarefas', rotulo: t('shell.rail.work'), rota: '/trabalho' },
    { chave: 'reunioes', icone: 'mic', rotulo: t('meetings.title'), rota: '/reunioes' },
    { chave: 'equipe', icone: 'pessoas', rotulo: t('shell.rail.team'), rota: '/equipe' },
    {
      chave: 'biblioteca',
      icone: 'biblioteca',
      rotulo: t('shell.rail.library'),
      rota: '/biblioteca',
      vivo: newLibrary,
    },
  ]
  const pages = menuItems.map((p) => ({
    ...p,
    ativo: (p.chave === page || (p.chave === 'equipe' && page === 'agentes')) && !phoneList,
  }))

  return (
    <div className={`app pagina-${page} ${compact ? 'compacta' : ''} ${phoneList ? 'lista-celular' : ''}`}>
      <nav className="app-trilho so-celular" aria-label={t('shell.rail.pages')}>
        <RailItem
          icone="conversa"
          rotulo={t('shell.rail.chats')}
          ativo={page === 'conversa' || phoneList}
          onClick={() => {
            setMoreOpen(false)
            setPhoneList((v) => !v)
          }}
        />
        <RailItem
          icone="caixa"
          rotulo={t('shell.rail.inbox')}
          titulo={t('shell.rail.inboxTitle')}
          ativo={page === 'caixa' && !phoneList}
          contador={request}
          vivo={newInbox}
          onClick={() => ir('/caixa')}
        />
        <RailItem
          icone="tarefas"
          rotulo={t('shell.rail.work')}
          titulo={t('shell.rail.workTitle')}
          ativo={page === 'trabalho' && !phoneList}
          vivo={running}
          onClick={() => ir('/trabalho')}
        />
        <button
          type="button"
          className={`trilho-item trilho-mais ${moreOpen ? 'ativo' : ''}`}
          aria-label={t('shell.rail.morePages')}
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((v) => !v)}
        >
          <Icon nome="pontos" tamanho={19} />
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
                ['pessoas', t('shell.rail.team'), '/equipe'],
                ['mic', t('meetings.title'), '/reunioes'],
                ['biblioteca', t('shell.rail.library'), '/biblioteca'],
                ['ajustes', t('shell.rail.settings'), '/ajustes'],
                ['pessoas', t('shell.account.yours'), '/ajustes/conta'],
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
                {route === '/ajustes/conta' ? (
                  <span className="avatar-pessoa pequeno">{initial(account.pessoa?.nome ?? '')}</span>
                ) : (
                  <Icon nome={icon} tamanho={20} />
                )}
                {label}
              </button>
            ))}
          </nav>
        </div>
      )}

      <LateralList
        compacta={compact}
        conversaAberta={openConversation}
        paginas={pages}
        ir={ir}
        buscar={() => setSearch(true)}
        novoAgente={() => newAgent()}
        alternaCompacta={() => setCompact((v) => !v)}
        atalhos={() => setShortcuts(true)}
      />

      <div className="app-cartao">
        <main className="app-conteudo">
          <RangeWithoutConnection />
          <RangeWithoutHttps />
          {RANGES.map(({ chave, Faixa }) => (
            <Faixa key={chave} rota={route} />
          ))}
          {screen}
        </main>
      </div>

      {BACKGROUND.map(({ chave, Fundo }) => (
        <Fundo key={chave} />
      ))}
      <FullDisk />
      {search && <Search fecha={() => setSearch(false)} />}
      {shortcuts && <Shortcuts fecha={() => setShortcuts(false)} />}
    </div>
  )
}

function RailItem({
  icone,
  rotulo,
  ativo,
  contador,
  vivo,
  onClick,
  so,
  titulo,
}: {
  icone: IconName
  rotulo: string
  titulo?: string
  ativo: boolean
  contador?: number
  vivo?: boolean
  onClick: () => void
  so?: 'largo'
}) {
  return (
    <button
      type="button"
      className={`trilho-item ${ativo ? 'ativo' : ''} ${so === 'largo' ? 'so-largo' : ''}`}
      aria-label={titulo ?? rotulo}
      aria-current={ativo ? 'page' : undefined}
      data-dica={titulo ?? rotulo}
      onClick={onClick}
    >
      <Icon nome={icone} tamanho={19} />
      <span className="trilho-rotulo">{rotulo}</span>
      {contador ? <span className="contador">{contador > 99 ? '99+' : contador}</span> : null}
      {vivo && !contador ? <span className="trilho-vivo" /> : null}
    </button>
  )
}
