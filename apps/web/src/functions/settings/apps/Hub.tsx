import {
  type Access,
  type Agent,
  APP_CATEGORIES,
  APPS_CATALOG,
  type AppCatalog,
  type AppCategory,
  type Connection,
  type UsageSummary,
} from '@broto/types'
import { useState } from 'react'
import { api, type GithubAppState } from '../../../client/api'
import { go } from '../../../client/route'
import { useAppState } from '../../../client/store'
import { type Key, t as tg, useT } from '../../../common/i18n'
import { forgetServerReason } from '../../../common/serverReason'
import { useAddressRollback } from '../../../hooks/address'
import { useLoad } from '../../../hooks/load'
import { AppIcon } from '../../../primitives/AppIcon'
import { Broto } from '../../../primitives/Broto'
import { Button, Label, when } from '../../../primitives/base'
import { Choice } from '../../../primitives/Choice'
import { Icon } from '../../../primitives/Icon'
import { noticesNotify } from '../../../primitives/Notices'
import { ConnectApp, STATE } from '../Apps'
import { GithubAppDetail } from '../GithubSection'
import { githubRow } from '../githubRow'
import { SettingsTabs, SettingsTop } from '../SettingsTop'
import { appsReturn } from './appsReturn'
import { ConnectionDetail } from './ConnectionDetail'
import { Integrations } from './Integrations'
import { SuggestedRoutine } from './SuggestedRoutine'
import { failingOften, usageLine } from './usages'
import { useCanConnect } from './useCanConnect'

export const hubKeyOf = (c: Connection) => `app:${c.id}`

let serverCatalog: AppCatalog[] | null = null

function useCatalog(ws: string): AppCatalog[] {
  const [c, setC] = useState<AppCatalog[]>(serverCatalog ?? APPS_CATALOG)
  useLoad(() => {
    if (serverCatalog) return
    api
      .catalogoApps(ws)
      .then((r) => {
        const fromServer = r.apps.map((a) => APPS_CATALOG.find((x) => x.id === a.id) ?? a)
        serverCatalog = fromServer
        setC(fromServer)
      })
      .catch(() => {})
  }, [ws])
  return c
}

export const withoutFinish = (c: Connection) =>
  c.estado === 'new' || c.estado === 'needs-login' || (c.estado === 'error' && c.ferramentas.length === 0)

export const quebrada = (c: Connection) => c.estado === 'error' && c.ferramentas.length > 0

const withAccess = (agents: Agent[], c: Connection) =>
  agents.filter((a) => (a.acessos[hubKeyOf(c)] ?? 'none') !== 'none')

export const whereRun = (c: Connection) => {
  if (c.transporte === 'stdio') return tg('settings.apps.onYourComputer')
  try {
    return new URL(c.url).host
  } catch {
    return c.url
  }
}

function Sprouts({ agentes, max = 3 }: { agentes: Agent[]; max?: number }) {
  return (
    <span className="pilha-brotos" aria-hidden="true">
      {agentes.slice(0, max).map((a) => (
        <Broto key={a.id} cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
      ))}
    </span>
  )
}

export function AppsSection({ sub, id }: { sub?: string | undefined; id?: string | undefined }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const can = useCanConnect()
  const ir = (rest = '') => go(`/w/${ws}/settings/apps${rest}`)
  if (sub === 'store') return <Store voltar={() => ir()} />
  if (sub === 'github') return <GithubAppDetail voltar={() => ir()} />
  if (sub === 'c' && id) return <ConnectionDetail id={id} voltar={() => ir()} />
  const tab = sub === 'access' ? 'access' : sub === 'integrations' && can ? 'integrations' : 'apps'
  return (
    <>
      <SettingsTop titulo={t('settings.apps.title')} texto={t('settings.apps.intro')}>
        {can && (
          <Button tipo="principal" onClick={() => ir('/store')}>
            {t('settings.apps.connectOne')}
          </Button>
        )}
      </SettingsTop>
      {!can && <p className="discreto margem-baixo">{t('settings.apps.askManager')}</p>}
      <SettingsTabs
        rotulo={t('settings.apps.title')}
        atual={tab}
        abas={[
          { chave: 'apps', nome: t('settings.apps.title'), rota: 'apps' },
          ...(can
            ? [
                {
                  chave: 'integrations',
                  nome: t('settings.apps.tab.integrations'),
                  rota: 'apps/integrations',
                },
              ]
            : []),
          { chave: 'access', nome: t('settings.apps.tab.access'), rota: 'apps/access' },
        ]}
      />
      {tab === 'apps' ? <Connected ir={ir} /> : tab === 'access' ? <AgentAccess /> : <Integrations />}
    </>
  )
}

function Connected({ ir }: { ir: (rest?: string) => void }) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const can = useCanConnect()
  const connections = useAppState((e) => e.painel?.conexoes) ?? []
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const [github, setGithub] = useState<GithubAppState | null>(null)
  const [own, setOwn] = useState(false)
  const [usages, setUsages] = useState<Record<string, UsageSummary>>({})
  const howMany = connections.length
  useLoad(
    (alive) =>
      api
        .usosDasConexoes(ws)
        .then((u) => alive() && setUsages(u))
        .catch(() => alive() && setUsages({})),
    [ws, howMany],
  )
  useLoad(
    () =>
      api
        .githubApp(ws)
        .then(setGithub)
        .catch(() => setGithub(null)),
    [ws],
  )
  const [rollback] = useState(() => {
    try {
      return appsReturn(location.search, document.cookie)
    } catch {
      return { conectado: null, failed: false, reason: '' }
    }
  })
  useAddressRollback(() => {
    document.cookie = forgetServerReason
    return Boolean(rollback.conectado || rollback.failed)
  })
  const notice = rollback.conectado
    ? { papel: 'pronto', texto: t('settings.apps.connectedOk') }
    : rollback.failed
      ? {
          papel: 'erro',
          texto: rollback.reason
            ? t('settings.apps.signinFailed', { erro: rollback.reason })
            : t('settings.apps.signinFailedUnknown'),
        }
      : null
  const recentlyConnected = rollback.conectado
    ? (connections.find((c) => c.id === rollback.conectado) ?? null)
    : null
  const catalog = useCatalog(ws)
  const vitrine = catalog.filter((a) => a.destaque && !connections.some((c) => c.app === a.id)).slice(0, 4)
  const githubMiss = can ? githubRow(github?.estado) : null
  const pending = connections.filter(withoutFinish)
  const quebradas = connections.filter(quebrada)
  const ready = connections.filter((c) => !withoutFinish(c) && !quebrada(c))
  const [testing, setTesting] = useState<string | null>(null)
  const test = async (c: Connection) => {
    setTesting(c.id)
    try {
      const { conexao: d } = await api.testaConexao(ws, c.id)
      const ok = d.estado === 'connected'
      noticesNotify(
        ok
          ? t('settings.apps.backWorking', { nome: c.nome })
          : (d.erro ?? t('settings.apps.stillDown', { nome: c.nome })),
        { erro: !ok },
      )
    } catch (e) {
      noticesNotify((e as Error).message, { erro: true })
    } finally {
      setTesting(null)
    }
  }
  const [finishing, setFinishing] = useState<string | null>(null)
  const [signInTo, setSignInTo] = useState<Record<string, string>>({})
  const finish = async (c: Connection) => {
    setFinishing(c.id)
    try {
      const r = await api.testaConexao(ws, c.id)
      if (r.entrar) {
        setSignInTo((x) => ({ ...x, [c.id]: r.entrar as string }))
        try {
          window.open(r.entrar, '_blank', 'noopener')
        } catch {}
      }
    } catch {
    } finally {
      setFinishing(null)
    }
  }

  return (
    <>
      {notice && <p className={`papel-texto-${notice.papel} margem-baixo`}>{notice.texto}</p>}
      {(githubMiss || pending.length > 0) && (
        <section className="grupo-apps">
          <h3>{t('settings.apps.setup.title')}</h3>
          <ul className="lista-apps">
            {pending.map((c) => (
              <li key={c.id} className="linha-conta">
                <AppIcon app={c.app} nome={c.nome} />
                <span className="item-textos">
                  <span className="item-nome">{c.nome}</span>
                  <span
                    className={`item-sub ${c.estado === 'error' ? 'papel-texto-erro' : 'papel-texto-atencao'}`}
                  >
                    {c.estado === 'error'
                      ? (c.erro ?? t('settings.apps.setup.failed'))
                      : c.autenticacao === 'oauth'
                        ? t('settings.apps.setup.needsSignin')
                        : t('settings.apps.setup.notFinished')}
                  </span>
                  {signInTo[c.id] && (
                    <a className="item-sub" href={signInTo[c.id]} target="_blank" rel="noreferrer">
                      {t('settings.apps.setup.openSignin')}
                    </a>
                  )}
                </span>
                {can && (
                  <Button pequeno tipo="principal" disabled={finishing === c.id} onClick={() => finish(c)}>
                    {finishing === c.id
                      ? t('settings.apps.setup.opening')
                      : c.autenticacao === 'oauth'
                        ? t('settings.apps.setup.signin')
                        : t('settings.apps.setup.retry')}
                  </Button>
                )}
                <button
                  type="button"
                  className="botao-icone"
                  aria-label={t('settings.apps.open', { nome: c.nome })}
                  onClick={() => ir(`/c/${c.id}`)}
                >
                  <Icon nome="direita" tamanho={16} />
                </button>
              </li>
            ))}
          </ul>
          {githubMiss && (
            <button type="button" className="linha-app" onClick={() => ir('/github')}>
              <AppIcon app="github" nome="GitHub" />
              <span className="item-textos">
                <span className="item-nome">{t('settings.apps.github.title')}</span>
                <span className={`item-sub papel-texto-${githubMiss.tone}`}>{t(githubMiss.status)}</span>
              </span>
              <span className="botao botao-secundario botao-p">{t(githubMiss.action)}</span>
              <Icon nome="direita" tamanho={16} />
            </button>
          )}
        </section>
      )}

      {quebradas.length > 0 && (
        <section className="grupo-apps">
          <h3>{t('settings.apps.broken.title')}</h3>
          <p className="discreto pequeno">{t('settings.apps.broken.hint')}</p>
          <ul className="lista-apps">
            {quebradas.map((c) => (
              <li key={c.id} className="linha-conta">
                <AppIcon app={c.app} nome={c.nome} />
                <span className="item-textos">
                  <span className="item-nome">{c.nome}</span>
                  <span className="item-sub papel-texto-erro">
                    {c.erro ?? t('settings.apps.broken.stopped')}
                  </span>
                </span>
                {can && (
                  <Button pequeno disabled={testing === c.id} onClick={() => test(c)}>
                    {testing === c.id
                      ? t('settings.apps.broken.testing')
                      : t('settings.apps.broken.testAgain')}
                  </Button>
                )}
                {can && c.autenticacao === 'oauth' && (
                  <Button pequeno tipo="principal" disabled={finishing === c.id} onClick={() => finish(c)}>
                    {t('settings.apps.broken.signinAgain')}
                  </Button>
                )}
                <button
                  type="button"
                  className="botao-icone"
                  aria-label={t('settings.apps.open', { nome: c.nome })}
                  onClick={() => ir(`/c/${c.id}`)}
                >
                  <Icon nome="direita" tamanho={16} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grupo-apps">
        <h3>{t('settings.apps.connected.title')}</h3>
        {ready.length === 0 ? (
          <div className="vazio-apps">
            <p className="discreto">
              {t(can ? 'settings.apps.connected.empty' : 'settings.apps.connected.none')}
            </p>
            {can && (
              <Button pequeno icone="mais" onClick={() => ir('/store')}>
                {t('settings.apps.connected.connectOne')}
              </Button>
            )}
          </div>
        ) : (
          <ul className="lista-apps">
            {ready.map((c) => {
              const who = withAccess(agents, c)
              const info = STATE[c.estado]
              return (
                <li key={c.id}>
                  <button type="button" className="linha-app" onClick={() => ir(`/c/${c.id}`)}>
                    <AppIcon app={c.app} nome={c.nome} />
                    <span className="item-textos">
                      <span className="item-nome">
                        {c.nome}
                        {c.estado !== 'connected' && <Label papel={info.papel}>{info.texto}</Label>}
                      </span>
                      <span className="item-sub">
                        {whereRun(c)} · {plural('settings.apps.tools', c.ferramentas.length)}
                      </span>
                      <span className={`item-sub ${failingOften(usages[c.id]) ? 'papel-texto-atencao' : ''}`}>
                        {usageLine(usages[c.id], when)}
                      </span>
                    </span>
                    <Sprouts agentes={who} />
                    <span className="item-sub quem-usa-contagem">
                      {who.length === 0
                        ? t('settings.apps.agents.none')
                        : plural('settings.apps.agents', who.length)}
                    </span>
                    <Icon nome="direita" tamanho={16} />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {can && (
          <p className="discreto pequeno">
            {t('settings.apps.missing')}{' '}
            <button type="button" className="link-botao" onClick={() => setOwn(true)}>
              {t('settings.apps.byAddress')}
            </button>
          </p>
        )}
      </section>
      {recentlyConnected && <SuggestedRoutine conexao={recentlyConnected} />}
      {own && <ConnectApp app="mcp" fecha={() => setOwn(false)} />}
      <section className="grupo-apps">
        <div className="linha">
          <h3>{t('settings.apps.suggestions')}</h3>
          <span className="espaco" />
          <button type="button" className="link-botao" onClick={() => ir('/store')}>
            {t('settings.apps.seeAll', { n: catalog.length })}
          </button>
        </div>
        <ul className="apps-sugeridos">
          {vitrine.map((a) => (
            <li key={a.id}>
              <AppIcon app={a.id} nome={a.nome} tamanho={32} />
              <span className="item-textos">
                <span className="item-nome">{a.nome}</span>
                <span className="item-sub">{a.descricao}</span>
              </span>
              {can && (
                <Button pequeno onClick={() => ir('/store')}>
                  {t('settings.apps.connect')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

export const ACCESS_OPTIONS: { valor: Access; chave: Key }[] = [
  { valor: 'none', chave: 'settings.apps.access.none' },
  { valor: 'read', chave: 'settings.apps.access.read' },
  { valor: 'write', chave: 'settings.apps.access.write' },
]

function AgentAccess() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const connections = useAppState((e) => e.painel?.conexoes) ?? []
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const [error, setError] = useState('')
  const change = async (a: Agent, c: Connection, v: Access) => {
    setError('')
    try {
      await api.mudaAgente(ws, a.id, { acessos: { ...a.acessos, [hubKeyOf(c)]: v } })
    } catch (e) {
      setError((e as Error).message)
    }
  }
  if (!connections.length) return <p className="discreto">{t('settings.apps.access.empty')}</p>
  return (
    <section className="grupo-apps">
      <p className="discreto pequeno">{t('settings.apps.access.hint')}</p>
      {error && (
        <p className="erro-texto pequeno" role="alert">
          {error}
        </p>
      )}
      <section className="matriz-acesso" aria-label={t('settings.apps.access.matrix')}>
        <table>
          <thead>
            <tr>
              <th scope="col">{t('settings.apps.access.agent')}</th>
              {connections.map((c) => (
                <th key={c.id} scope="col">
                  <span className="matriz-app">
                    <AppIcon app={c.app} nome={c.nome} tamanho={22} />
                    {c.nome}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {agents.map((a) => (
              <tr key={a.id}>
                <th scope="row">
                  <span className="matriz-agente">
                    <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
                    <span className="item-textos">
                      <span className="item-nome">{a.nome}</span>
                      {a.funcao && <span className="item-sub">{a.funcao}</span>}
                    </span>
                  </span>
                </th>
                {connections.map((c) => {
                  const v = a.acessos[hubKeyOf(c)] ?? 'none'
                  return (
                    <td key={c.id} className={`acesso-${v}`}>
                      <Choice<Access>
                        rotulo={t('settings.apps.access.cell', { agente: a.nome, app: c.nome })}
                        tamanho="p"
                        variante="fantasma"
                        valor={v}
                        opcoes={ACCESS_OPTIONS.map((o) => ({ valor: o.valor, rotulo: t(o.chave) }))}
                        muda={(x) => change(a, c, x)}
                      />
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </section>
  )
}

export function Return({ voltar, texto }: { voltar: () => void; texto?: string }) {
  const { t } = useT()
  return (
    <button type="button" className="link-voltar" onClick={voltar}>
      <Icon nome="esquerda" tamanho={14} /> {texto ?? t('settings.apps.title')}
    </button>
  )
}

type Shelf = 'destaques' | AppCategory

function Store({ voltar }: { voltar: () => void }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const can = useCanConnect()
  const connections = useAppState((e) => e.painel?.conexoes) ?? []
  const [tab, setTab] = useState<Shelf>('destaques')
  const [search, setSearch] = useState('')
  const [connect, setConnect] = useState<string | null>(null)
  const catalog = useCatalog(ws)
  const categories = APP_CATEGORIES.filter((c) => catalog.some((a) => a.categoria === c.id))
  const term = search.trim().toLowerCase()
  const findings = term ? catalog.filter((a) => `${a.nome} ${a.descricao}`.toLowerCase().includes(term)) : []
  const doOpen = (app: string) => {
    const already = connections.find((c) => c.app === app)
    if (already) go(`/w/${ws}/settings/apps/c/${already.id}`)
    else setConnect(app)
  }
  const highlights = catalog.filter((a) => a.destaque)

  return (
    <>
      <Return voltar={voltar} />
      <header className="loja-topo">
        <h2>{t('settings.apps.store.title')}</h2>
        <span className="espaco" />
        <label className="busca-loja">
          <Icon nome="busca" tamanho={14} />
          <input
            aria-label={t('settings.apps.store.searchLabel')}
            placeholder={t('settings.apps.store.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </header>
      {!can && <p className="discreto margem-baixo">{t('settings.apps.askManager')}</p>}
      {!term && (
        <nav className="abas-pagina" aria-label={t('settings.apps.store.shelves')}>
          {[{ id: 'destaques' as Shelf, nome: t('settings.apps.store.featured') }, ...categories].map((c) => (
            <button
              key={c.id}
              type="button"
              className={tab === c.id ? 'sel' : ''}
              aria-current={tab === c.id ? 'page' : undefined}
              onClick={() => setTab(c.id)}
            >
              {c.nome}
            </button>
          ))}
        </nav>
      )}

      {term ? (
        findings.length ? (
          <StoreList apps={findings.map((a) => a.id)} abre={doOpen} />
        ) : (
          <p className="discreto">{t('settings.apps.store.nothing', { termo: search.trim() })}</p>
        )
      ) : tab === 'destaques' ? (
        <>
          <div className="vitrine">
            {highlights.map((a, i) => (
              <button
                key={a.id}
                type="button"
                className={`vitrine-cartao ${i === 0 ? 'grande' : ''}`}
                style={{ '--cor-app': a.cor } as never}
                onClick={() => doOpen(a.id)}
                disabled={!can && !connections.some((c) => c.app === a.id)}
              >
                <AppIcon app={a.id} nome={a.nome} tamanho={i === 0 ? 56 : 40} />
                <span className="item-textos">
                  <strong>{a.nome}</strong>
                  <span className="item-sub">{a.descricao}</span>
                </span>
                {connections.some((c) => c.app === a.id && !withoutFinish(c)) && (
                  <Label papel="pronto">{t('settings.apps.store.badge')}</Label>
                )}
              </button>
            ))}
          </div>
          {categories.map((c) => {
            const apps = catalog.filter((a) => a.categoria === c.id)
            return (
              <section key={c.id} className="grupo-apps">
                <div className="linha">
                  <h3>{c.nome}</h3>
                  <span className="espaco" />
                  {apps.length > 4 && (
                    <button type="button" className="link-botao pequeno" onClick={() => setTab(c.id)}>
                      {t('settings.apps.store.seeAll')}
                    </button>
                  )}
                </div>
                <StoreList apps={apps.slice(0, 4).map((a) => a.id)} abre={doOpen} />
              </section>
            )
          })}
        </>
      ) : (
        <StoreList apps={catalog.filter((a) => a.categoria === tab).map((a) => a.id)} abre={doOpen} />
      )}

      {can && (
        <section className="grupo-apps">
          <button type="button" className="linha-app" onClick={() => setConnect('mcp')}>
            <AppIcon app="mcp" nome="MCP" />
            <span className="item-textos">
              <span className="item-nome">{t('settings.apps.store.customMcp')}</span>
              <span className="item-sub">{t('settings.apps.store.customMcpHint')}</span>
            </span>
            <Icon nome="direita" tamanho={16} />
          </button>
        </section>
      )}
      {connect && <ConnectApp app={connect} fecha={() => setConnect(null)} />}
    </>
  )
}

function StoreList({ apps, abre }: { apps: string[]; abre: (app: string) => void }) {
  const { t } = useT()
  const can = useCanConnect()
  const connections = useAppState((e) => e.painel?.conexoes) ?? []
  return (
    <ul className="lista-loja">
      {apps.map((id) => {
        const a = APPS_CATALOG.find((x) => x.id === id)
        if (!a) return null
        const connected = connections.some((c) => c.app === a.id && !withoutFinish(c))
        return (
          <li key={a.id}>
            <button
              type="button"
              className="linha-app"
              onClick={() => abre(a.id)}
              disabled={!can && !connections.some((c) => c.app === a.id)}
            >
              <AppIcon app={a.id} nome={a.nome} />
              <span className="item-textos">
                <span className="item-nome">
                  {a.nome}{' '}
                  <span className="chip-mcp">
                    {a.transporte === 'stdio' ? t('settings.apps.store.local') : 'MCP'}
                  </span>
                </span>
                <span className="item-sub">{a.descricao}</span>
              </span>
              {connected && (
                <span className="papel-texto-pronto pequeno">{t('settings.apps.store.connectedLabel')}</span>
              )}
              <Icon nome="direita" tamanho={16} />
            </button>
          </li>
        )
      })}
    </ul>
  )
}
