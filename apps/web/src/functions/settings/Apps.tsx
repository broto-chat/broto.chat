import { APPS_CATALOG, type Connection, officialApp, validReading } from '@broto/types'
import { type FormEvent, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, type Call, type NewConnection } from '../../client/api'
import { useAppState } from '../../client/store'
import { t as traduz, useT } from '../../common/i18n'
import { useEvent } from '../../hooks/event'
import { useWhenChange } from '../../hooks/whenChange'
import { AppIcon } from '../../primitives/AppIcon'
import { Broto } from '../../primitives/Broto'
import { Button, Field, IconButton, Interruptor, Label, type Role, Segmented } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { noticesNotify } from '../../primitives/Notices'

export const STATE: Record<Connection['estado'], { papel: Role; texto: string }> = {
  new: {
    papel: 'neutro',
    get texto() {
      return traduz('settings.apps.state.new')
    },
  },
  connected: {
    papel: 'pronto',
    get texto() {
      return traduz('settings.apps.state.on')
    },
  },
  'needs-login': {
    papel: 'atencao',
    get texto() {
      return traduz('settings.apps.state.signIn')
    },
  },
  error: {
    papel: 'erro',
    get texto() {
      return traduz('settings.apps.state.error')
    },
  },
  disconnected: {
    papel: 'neutro',
    get texto() {
      return traduz('settings.apps.state.off')
    },
  },
}

interface HeaderLine {
  chave: number
  nome: string
  valor: string
}

type HowItSignsIn = 'automatico' | 'none' | 'token' | 'oauth' | 'oauth-proprio' | `modo:${string}`

export function ConnectApp({
  app,
  onClose,
  base,
  reconnect,
}: {
  app: string
  onClose: () => void
  base?: Connection
  reconnect?: Connection
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const origem = reconnect ?? base
  const model = APPS_CATALOG.find((a) => a.id === (origem?.app ?? app))
  const own = !model
  const stdio = (origem?.transporte ?? model?.transporte) === 'stdio'
  const [nome, setName] = useState(reconnect ? reconnect.nome : base ? '' : (model?.nome ?? ''))
  const [transport, setTransport] = useState<Connection['transporte']>(
    origem?.transporte ?? model?.transporte ?? 'http',
  )
  const [url, setUrl] = useState(
    origem?.transporte === 'http' ? origem.url : model?.transporte === 'stdio' ? '' : (model?.url ?? ''),
  )
  const [command, setCommand] = useState(
    origem?.transporte === 'stdio'
      ? [origem.url, ...origem.args].join(' ')
      : model?.transporte === 'stdio'
        ? [model.url, ...(model.args ?? [])].join(' ')
        : '',
  )
  const initial: HowItSignsIn = origem
    ? origem.autenticacao === 'github-app'
      ? 'token'
      : origem.autenticacao
    : own
      ? 'automatico'
      : model.autenticacao === 'github-app'
        ? 'token'
        : model.autenticacao
  const [how, setHow] = useState<HowItSignsIn>(initial)
  const [token, setToken] = useState('')
  const [email, setEmail] = useState('')
  const [clientId, setClientId] = useState('')
  const [secretClient, setSecretClient] = useState('')
  const [headers, setHeaders] = useState<HeaderLine[]>(() =>
    (origem?.cabecalhos ?? []).map((n, i) => ({ chave: i + 1, nome: n, valor: '' })),
  )
  const [swapHeaders, setSwapHeaders] = useState(!reconnect)
  const [advanced, setAdvanced] = useState(Boolean(own && !reconnect))
  const [who, setWho] = useState<string[]>(() =>
    base
      ? agents.filter((a) => (a.acessos[`app:${base.id}`] ?? 'none') !== 'none').map((a) => a.id)
      : agents.map((a) => a.id),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<Call | null>(null)

  useEvent('janela', 'keydown', (e) => e.key === 'Escape' && onClose())

  const mode = how.startsWith('modo:') ? model?.modosToken?.find((m) => `modo:${m.id}` === how) : undefined
  const needsToken = how === 'token' || Boolean(mode)
  const oauth = how === 'oauth' || how === 'oauth-proprio'
  const http = transport === 'http' && !stdio

  const asOptions: { valor: HowItSignsIn; texto: string }[] = reconnect
    ? []
    : own
      ? transport === 'http'
        ? [
            { valor: 'automatico', texto: t('settings.apps.how.auto') },
            { valor: 'token', texto: t('settings.apps.how.key') },
            { valor: 'oauth-proprio', texto: t('settings.apps.how.ownOauth') },
          ]
        : []
      : [
          ...(model.autenticacao === 'oauth'
            ? [{ valor: 'oauth' as HowItSignsIn, texto: t('settings.apps.how.account') }]
            : model.autenticacao === 'token'
              ? [{ valor: 'token' as HowItSignsIn, texto: t('settings.apps.how.key') }]
              : []),
          ...(model.modosToken ?? []).map((m) => ({
            valor: `modo:${m.id}` as HowItSignsIn,
            texto: m.rotulo,
          })),
          ...(model.autenticacao === 'oauth' && !model.precisaCliente
            ? [{ valor: 'oauth-proprio' as HowItSignsIn, texto: t('settings.apps.how.ownOauth') }]
            : []),
        ]

  const headerList = () =>
    headers.map((h) => ({ nome: h.nome.trim(), valor: h.valor })).filter((h) => h.nome || h.valor)

  const connect = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const hs = http && swapHeaders ? headerList() : undefined
      const credentials = {
        ...(token.trim() ? { token: token.trim() } : {}),
        ...(mode?.email && email.trim() ? { email: email.trim() } : {}),
        ...(clientId.trim() ? { clienteId: clientId.trim() } : {}),
        ...(secretClient.trim() ? { clienteSegredo: secretClient.trim() } : {}),
      }
      if (reconnect) {
        const r = await api.reconectaConexao(ws, reconnect.id, {
          ...credentials,
          ...(hs ? { cabecalhos: hs } : {}),
        })
        setDone(r)
        openInput(r)
        return
      }
      const parts = command.trim().split(/\s+/).filter(Boolean)
      const authentication: NewConnection['autenticacao'] | undefined =
        how === 'oauth-proprio'
          ? 'oauth'
          : how === 'automatico' || how === 'none' || how === 'token' || how === 'oauth'
            ? how
            : undefined
      const d: NewConnection = {
        app: model?.id ?? 'mcp',
        ...(nome.trim() ? { nome: nome.trim() } : !own ? { nome: model.nome } : {}),
        agentes: who,
        ...(own || stdio
          ? transport === 'stdio' || stdio
            ? { transporte: 'stdio' as const, url: parts[0] ?? '', args: parts.slice(1) }
            : { transporte: transport, url: url.trim() }
          : url.trim() && url.trim() !== model.url
            ? { url: url.trim() }
            : {}),
        ...(own || (authentication && authentication !== model.autenticacao)
          ? { autenticacao: authentication }
          : {}),
        ...credentials,
        ...(mode ? { modoToken: mode.id } : {}),
        ...(hs?.length ? { cabecalhos: hs } : {}),
      }
      const r = await api.criaConexao(ws, d)
      setDone(r)
      openInput(r)
    } catch (x) {
      setError((x as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const openInput = (r: Call) => {
    if (!r.entrar) return
    try {
      window.open(r.entrar, '_blank', 'noopener')
    } catch {}
  }

  const appName = model?.nome ?? (nome || t('settings.apps.appFallback'))
  const title = reconnect
    ? t('settings.apps.title.reconnect', { nome: reconnect.nome })
    : base
      ? t('settings.apps.title.another', { nome: base.nome })
      : own
        ? t('settings.apps.title.address')
        : t('settings.apps.title.connect', { nome: model.nome })
  const subtitle = reconnect
    ? reconnect.autenticacao === 'oauth'
      ? t('settings.apps.sub.reopen')
      : t('settings.apps.sub.change')
    : base
      ? t('settings.apps.sub.another')
      : own
        ? t('settings.apps.sub.any')
        : model.descricao

  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking outside closes; the keyboard closes with Esc
    <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <dialog open className="modal modal-medio" aria-label={title}>
        <header className="modal-topo">
          <AppIcon app={model?.id ?? 'mcp'} name={nome || 'MCP'} size={40} />
          <div>
            <h2>{title}</h2>
            <p className="discreto">{subtitle}</p>
          </div>
          <IconButton icone="x" rotulo={t('settings.apps.close')} onClick={onClose} />
        </header>
        {done ? (
          <Result ligacao={done} onClose={onClose} />
        ) : (
          <form onSubmit={connect}>
            <div className="modal-corpo">
              {own && !reconnect && !base && (
                <div>
                  <p className="campo-rotulo">{t('settings.apps.where')}</p>
                  <Segmented
                    label={t('settings.apps.where')}
                    value={transport}
                    options={[
                      { valor: 'http', texto: t('settings.apps.where.http') },
                      { valor: 'stdio', texto: t('settings.apps.where.stdio') },
                    ]}
                    onChange={(v) => {
                      setTransport(v)
                      if (v === 'stdio') setHow('none')
                      else setHow('automatico')
                    }}
                  />
                </div>
              )}
              {!reconnect &&
                (own || stdio) &&
                (transport === 'http' && !stdio ? (
                  <Field label={t('settings.apps.mcpAddress')}>
                    <input
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      required
                      type="url"
                      className="mono"
                      placeholder={t('settings.apps.mcpAddress.placeholder')}
                    />
                  </Field>
                ) : (
                  <Field label={t('settings.apps.command')} hint={t('settings.apps.command.hint')}>
                    <input
                      value={command}
                      onChange={(e) => setCommand(e.target.value)}
                      required
                      className="mono"
                      placeholder={t('settings.apps.command.placeholder')}
                    />
                  </Field>
                ))}
              {(base || (!reconnect && !own && !stdio)) && !advanced && (
                <Field label={t('settings.apps.name')} hint={t('settings.apps.name.hint')}>
                  <input
                    value={nome}
                    onChange={(e) => setName(e.target.value)}
                    required={Boolean(base)}
                    placeholder={base ? t('settings.apps.name.other', { nome: base.nome }) : model?.nome}
                  />
                </Field>
              )}
              {asOptions.length > 1 && (
                <div>
                  <p className="campo-rotulo">{t('settings.apps.howIn')}</p>
                  <Segmented
                    label={t('settings.apps.howIn')}
                    value={how}
                    options={asOptions}
                    onChange={setHow}
                  />
                </div>
              )}
              {how === 'automatico' && !reconnect && (
                <p className="discreto pequeno">{t('settings.apps.autoHint')}</p>
              )}
              {mode?.email && (
                <Field label={t('settings.apps.accountEmail')}>
                  <input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    type="email"
                    autoComplete="off"
                  />
                </Field>
              )}
              {needsToken && (
                <Field
                  label={mode && !mode.email ? t('settings.apps.key') : t('settings.apps.how.key')}
                  hint={mode?.ajuda ?? model?.ajudaToken ?? t('settings.apps.keyHint')}
                >
                  <div className="campo-com-acao">
                    <input
                      value={token}
                      onChange={(e) => setToken(e.target.value)}
                      required={!reconnect}
                      type="password"
                      autoComplete="off"
                      className="mono"
                      placeholder={reconnect ? t('settings.apps.token.placeholder') : undefined}
                    />
                    {model?.linkToken && !mode && (
                      <a
                        className="botao botao-secundario botao-p"
                        href={model.linkToken}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Icon name="externo" size={14} />
                        {t('settings.apps.token.create')}
                      </a>
                    )}
                  </div>
                </Field>
              )}
              {oauth && (
                <>
                  <p className="discreto pequeno">
                    <Icon name="cadeado" size={12} className="inline" /> {t('settings.apps.oauth.before')}
                    {appName}
                    {t('settings.apps.oauth.after')}
                  </p>
                  {model?.ajudaOauth && !reconnect && <p className="discreto pequeno">{model.ajudaOauth}</p>}
                  {(model?.precisaCliente || how === 'oauth-proprio' || (reconnect && how === 'oauth')) && (
                    <details
                      open={Boolean(model?.precisaCliente || how === 'oauth-proprio')}
                      className="detalhes-cliente"
                    >
                      <summary>
                        {model?.precisaCliente
                          ? t('settings.apps.client.required')
                          : reconnect
                            ? t('settings.apps.client.change')
                            : t('settings.apps.client.own')}
                      </summary>
                      {model?.precisaCliente && <p className="discreto pequeno">{model.precisaCliente}</p>}
                      <p className="discreto pequeno">
                        {t('settings.apps.client.return')}
                        <code>{`${location.origin}/api/oauth/callback`}</code>
                      </p>
                      <div className="grade-2">
                        <Field label={t('settings.apps.client.id')}>
                          <input
                            value={clientId}
                            onChange={(e) => setClientId(e.target.value)}
                            required={Boolean(model?.precisaCliente || how === 'oauth-proprio') && !reconnect}
                            className="mono"
                          />
                        </Field>
                        <Field label={t('settings.apps.client.secret')}>
                          <input
                            value={secretClient}
                            onChange={(e) => setSecretClient(e.target.value)}
                            type="password"
                            autoComplete="off"
                            className="mono"
                          />
                        </Field>
                      </div>
                    </details>
                  )}
                </>
              )}

              {advanced && (
                <section className="avancado-conexao" aria-label={t('settings.apps.advanced.label')}>
                  {!reconnect && (
                    <Field
                      label={t('settings.apps.name')}
                      hint={own ? t('settings.apps.name.hintOwn') : t('settings.apps.name.hint2')}
                    >
                      <input
                        value={nome}
                        onChange={(e) => setName(e.target.value)}
                        required={Boolean(base)}
                        placeholder={own ? t('settings.apps.name.placeholderOwn') : (model?.nome ?? '')}
                      />
                    </Field>
                  )}
                  {!reconnect && !own && !stdio && model.enderecos && (
                    <div>
                      <p className="campo-rotulo">{t('settings.apps.region')}</p>
                      <Choice
                        label={t('settings.apps.region')}
                        value={model.enderecos.find((x) => x.url === url)?.url ?? ''}
                        empty={t('settings.apps.region.own')}
                        full
                        options={model.enderecos.map((x) => ({ valor: x.url, rotulo: x.rotulo }))}
                        onChange={setUrl}
                      />
                    </div>
                  )}
                  {!reconnect && !own && !stdio && (
                    <Field label={t('settings.apps.mcpAddress')} hint={t('settings.apps.address.hint')}>
                      <input
                        value={url}
                        onChange={(e) => setUrl(e.target.value)}
                        type="url"
                        className="mono"
                      />
                    </Field>
                  )}
                  {http && (
                    <div className="cabecalhos-conexao">
                      <p className="campo-rotulo">{t('settings.apps.headers.title')}</p>
                      <p className="discreto pequeno">{t('settings.apps.headers.hint')}</p>
                      {!swapHeaders ? (
                        <p className="discreto pequeno">
                          {t('settings.apps.headers.sendsToday', {
                            lista:
                              (reconnect?.cabecalhos ?? []).join(', ') || t('settings.apps.headers.none'),
                          })}
                          <button type="button" className="link-botao" onClick={() => setSwapHeaders(true)}>
                            {t('settings.apps.headers.change')}
                          </button>
                        </p>
                      ) : (
                        <>
                          {headers.length > 0 && (
                            <ul className="lista-cabecalhos">
                              {headers.map((h, i) => (
                                <li key={h.chave}>
                                  <input
                                    aria-label={t('settings.apps.headers.nameLabel', { n: i + 1 })}
                                    value={h.nome}
                                    placeholder={t('settings.apps.headers.namePlaceholder')}
                                    className="mono"
                                    onChange={(e) =>
                                      setHeaders((l) =>
                                        l.map((x) =>
                                          x.chave === h.chave ? { ...x, nome: e.target.value } : x,
                                        ),
                                      )
                                    }
                                  />
                                  <input
                                    aria-label={t('settings.apps.headers.valueLabel', { n: i + 1 })}
                                    value={h.valor}
                                    type="password"
                                    autoComplete="off"
                                    className="mono"
                                    required={Boolean(h.nome.trim())}
                                    onChange={(e) =>
                                      setHeaders((l) =>
                                        l.map((x) =>
                                          x.chave === h.chave ? { ...x, valor: e.target.value } : x,
                                        ),
                                      )
                                    }
                                  />
                                  <IconButton
                                    icone="x"
                                    rotulo={t('settings.apps.headers.removeLabel', { n: i + 1 })}
                                    onClick={() => setHeaders((l) => l.filter((x) => x.chave !== h.chave))}
                                  />
                                </li>
                              ))}
                            </ul>
                          )}
                          <Button
                            pequeno
                            tipo="secundario"
                            icone="mais"
                            disabled={headers.length >= 20}
                            onClick={() =>
                              setHeaders((l) => [
                                ...l,
                                { chave: Math.max(0, ...l.map((x) => x.chave)) + 1, nome: '', valor: '' },
                              ])
                            }
                          >
                            {t('settings.apps.headers.add')}
                          </Button>
                        </>
                      )}
                    </div>
                  )}
                </section>
              )}

              {!reconnect && (
                <fieldset className="quem-usa" aria-label={t('settings.apps.who')}>
                  <p className="campo-rotulo">{t('settings.apps.who')}</p>
                  <div className="filtros">
                    {agents.map((a) => {
                      const sel = who.includes(a.id)
                      return (
                        <button
                          key={a.id}
                          type="button"
                          aria-pressed={sel}
                          className={`pilula pilula-agente ${sel ? 'sel' : ''}`}
                          onClick={() => setWho((q) => (sel ? q.filter((x) => x !== a.id) : [...q, a.id]))}
                        >
                          <Broto color={a.cor} agentId={a.id} expression={a.expressao} size={18} /> {a.nome}
                        </button>
                      )
                    })}
                  </div>
                  <p className="discreto pequeno">{t('settings.apps.who.hint', { app: appName })}</p>
                </fieldset>
              )}
            </div>
            <footer className="modal-rodape">
              {(http || !own) && (
                <button type="button" className="link-botao" onClick={() => setAdvanced((v) => !v)}>
                  <Icon name="filtro" size={14} className="inline" />{' '}
                  {advanced ? t('settings.apps.advanced.hide') : t('settings.apps.advanced.show')}
                </button>
              )}
              {error && <span className="erro-texto">{error}</span>}
              <span className="espaco" />
              <Button tipo="fantasma" onClick={onClose}>
                {t('settings.apps.cancel')}
              </Button>
              <Button tipo="principal" type="submit" icone="tomada" disabled={busy}>
                {busy
                  ? t('settings.apps.connecting')
                  : reconnect
                    ? oauth
                      ? t('settings.apps.signInAgain')
                      : t('settings.apps.reconnect')
                    : oauth
                      ? t('settings.apps.connectSignIn')
                      : t('settings.apps.connect')}
              </Button>
            </footer>
          </form>
        )}
      </dialog>
    </div>,
    document.body,
  )
}

function Result({ ligacao, onClose }: { ligacao: Call; onClose: () => void }) {
  const { t, plural } = useT()
  const c = useAppState((e) => e.painel?.conexoes.find((x) => x.id === ligacao.conexao.id)) ?? ligacao.conexao
  return (
    <>
      <div className="modal-corpo resultado-conexao">
        {c.estado === 'connected' ? (
          <>
            <Broto color="vert" state="replied" size={104} interactive />
            <h3>{t('settings.apps.result.on', { nome: c.nome })}</h3>
            <p className="discreto">
              {plural('settings.apps.result.tools', c.ferramentas.length, { nome: c.nome })}
            </p>
            <ToolList connection={c} />
          </>
        ) : ligacao.entrar && c.estado !== 'error' ? (
          <>
            <Broto color="ouro" state="waiting" size={104} interactive />
            <h3>{t('settings.apps.result.signIn')}</h3>
            <p className="discreto">{t('settings.apps.result.signInHint', { nome: c.nome })}</p>
            <a className="botao botao-principal" href={ligacao.entrar} target="_blank" rel="noreferrer">
              <Icon name="link" size={16} /> {t('settings.apps.result.signInButton', { nome: c.nome })}
            </a>
          </>
        ) : (
          <>
            <Broto color="rose" state="failed" size={104} interactive />
            <h3>{t('settings.apps.result.failed')}</h3>
            <p className="erro-texto">{c.erro ?? t('settings.apps.result.unknown')}</p>
            <p className="discreto pequeno">{t('settings.apps.result.saved')}</p>
          </>
        )}
      </div>
      <footer className="modal-rodape">
        <span className="espaco" />
        <Button tipo="principal" onClick={onClose}>
          {t('settings.apps.result.done')}
        </Button>
      </footer>
    </>
  )
}

export function ToolList({ connection }: { connection: Connection }) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const can = useAppState((e) => e.painel?.permissoes.includes('apps.conectar') ?? false)
  const [c, setC] = useState(connection)
  const [all, setAll] = useState(false)
  const [marking, setMarking] = useState<string | null>(null)
  useWhenChange([connection], () => setC(connection))
  if (!c.ferramentas.length) return null
  const official = officialApp(c)
  const changed = c.ferramentas.filter((f) => f.alterada).length
  const mark = async (f: Connection['ferramentas'][number], readingOnly: boolean) => {
    if (!f.impressao) return
    setMarking(f.nome)
    try {
      setC(await api.marcaLeitura(ws, c.id, f.nome, readingOnly, f.impressao))
    } catch (e) {
      noticesNotify((e as Error).message, { erro: true })
    } finally {
      setMarking(null)
    }
  }
  const seenList = all ? c.ferramentas : c.ferramentas.slice(0, 60)
  return (
    <>
      {!official && (
        <p className="discreto pequeno">
          {t('settings.apps.tools.unofficial.before')}
          <strong>{t('settings.apps.tools.unofficial.read')}</strong>
          {t('settings.apps.tools.unofficial.after')}
          {can ? t('settings.apps.tools.markCan') : t('settings.apps.tools.markCannot')}
        </p>
      )}
      {changed > 0 && <p className="aviso-linha atencao">{plural('settings.apps.tools.changed', changed)}</p>}
      <ul className="lista-ferramentas-app">
        {seenList.map((f) => {
          const reading = validReading(c, f)
          return (
            <li key={f.nome}>
              <code>{f.nome}</code>
              <span className="discreto">{f.titulo !== f.nome ? f.titulo : f.descricao.split('.')[0]}</span>
              <span className="espaco" />
              {f.alterada && <Label kind="atencao">{t('settings.apps.tools.tagChanged')}</Label>}
              {f.destrutiva ? (
                <Label kind="risco">{t('settings.apps.tools.tagAsk')}</Label>
              ) : reading ? (
                <Label kind="neutro">{t('settings.apps.tools.tagRead')}</Label>
              ) : (
                <Label kind="atencao">{t('settings.apps.tools.tagWrite')}</Label>
              )}
              {can && f.impressao && !f.destrutiva && (
                <span className="marca-leitura" title={t('settings.apps.tools.countsHint')}>
                  <Interruptor
                    enabled={reading}
                    label={t('settings.apps.tools.countsLabel', { nome: f.nome })}
                    onChange={(v) => marking === null && void mark(f, v)}
                  />
                </span>
              )}
            </li>
          )
        })}
      </ul>
      {c.ferramentas.length > 60 && !all && (
        <button type="button" className="link-botao" onClick={() => setAll(true)}>
          {t('settings.apps.tools.seeAll', { n: c.ferramentas.length })}
        </button>
      )}
    </>
  )
}
