import { APPS_CATALOG, type Connection, officialApp, validReading } from '@broto/tipos'
import { type FormEvent, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, type Ligacao, type NovaConexao } from '../../cliente/api'
import { useEstado } from '../../cliente/store'
import { t as traduz, useT } from '../../comum/i18n'
import { useEvento } from '../../ganchos/evento'
import { useQuandoMuda } from '../../ganchos/quandoMuda'
import { avisa } from '../../primitivas/Avisos'
import { Broto } from '../../primitivas/Broto'
import {
  Botao,
  BotaoIcone,
  Campo,
  Etiqueta,
  Interruptor,
  type Papel,
  Segmentado,
} from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone } from '../../primitivas/Icone'
import { IconeApp } from '../../primitivas/IconeApp'

export const ESTADO: Record<Connection['estado'], { papel: Papel; texto: string }> = {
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

interface LinhaCabecalho {
  chave: number
  nome: string
  valor: string
}

type ComoEntra = 'automatico' | 'none' | 'token' | 'oauth' | 'oauth-proprio' | `modo:${string}`

export function ConectarApp({
  app,
  fecha,
  base,
  reconectar,
}: {
  app: string
  fecha: () => void
  base?: Connection
  reconectar?: Connection
}) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const origem = reconectar ?? base
  const modelo = APPS_CATALOG.find((a) => a.id === (origem?.app ?? app))
  const proprio = !modelo
  const stdio = (origem?.transporte ?? modelo?.transporte) === 'stdio'
  const [nome, setNome] = useState(reconectar ? reconectar.nome : base ? '' : (modelo?.nome ?? ''))
  const [transporte, setTransporte] = useState<Connection['transporte']>(
    origem?.transporte ?? modelo?.transporte ?? 'http',
  )
  const [url, setUrl] = useState(
    origem?.transporte === 'http' ? origem.url : modelo?.transporte === 'stdio' ? '' : (modelo?.url ?? ''),
  )
  const [comando, setComando] = useState(
    origem?.transporte === 'stdio'
      ? [origem.url, ...origem.args].join(' ')
      : modelo?.transporte === 'stdio'
        ? [modelo.url, ...(modelo.args ?? [])].join(' ')
        : '',
  )
  const inicial: ComoEntra = origem
    ? origem.autenticacao === 'github-app'
      ? 'token'
      : origem.autenticacao
    : proprio
      ? 'automatico'
      : modelo.autenticacao === 'github-app'
        ? 'token'
        : modelo.autenticacao
  const [como, setComo] = useState<ComoEntra>(inicial)
  const [token, setToken] = useState('')
  const [email, setEmail] = useState('')
  const [clienteId, setClienteId] = useState('')
  const [clienteSegredo, setClienteSegredo] = useState('')
  const [cabecalhos, setCabecalhos] = useState<LinhaCabecalho[]>(() =>
    (origem?.cabecalhos ?? []).map((n, i) => ({ chave: i + 1, nome: n, valor: '' })),
  )
  const [trocaCabecalhos, setTrocaCabecalhos] = useState(!reconectar)
  const [avancado, setAvancado] = useState(Boolean(proprio && !reconectar))
  const [quem, setQuem] = useState<string[]>(() =>
    base
      ? agentes.filter((a) => (a.acessos[`app:${base.id}`] ?? 'nenhum') !== 'nenhum').map((a) => a.id)
      : agentes.map((a) => a.id),
  )
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [feito, setFeito] = useState<Ligacao | null>(null)

  useEvento('janela', 'keydown', (e) => e.key === 'Escape' && fecha())

  const modo = como.startsWith('modo:') ? modelo?.modosToken?.find((m) => `modo:${m.id}` === como) : undefined
  const precisaToken = como === 'token' || Boolean(modo)
  const oauth = como === 'oauth' || como === 'oauth-proprio'
  const http = transporte === 'http' && !stdio

  const opcoesComo: { valor: ComoEntra; texto: string }[] = reconectar
    ? []
    : proprio
      ? transporte === 'http'
        ? [
            { valor: 'automatico', texto: t('settings.apps.how.auto') },
            { valor: 'token', texto: t('settings.apps.how.key') },
            { valor: 'oauth-proprio', texto: t('settings.apps.how.ownOauth') },
          ]
        : []
      : [
          ...(modelo.autenticacao === 'oauth'
            ? [{ valor: 'oauth' as ComoEntra, texto: t('settings.apps.how.account') }]
            : modelo.autenticacao === 'token'
              ? [{ valor: 'token' as ComoEntra, texto: t('settings.apps.how.key') }]
              : []),
          ...(modelo.modosToken ?? []).map((m) => ({ valor: `modo:${m.id}` as ComoEntra, texto: m.rotulo })),
          ...(modelo.autenticacao === 'oauth' && !modelo.precisaCliente
            ? [{ valor: 'oauth-proprio' as ComoEntra, texto: t('settings.apps.how.ownOauth') }]
            : []),
        ]

  const listaCabecalhos = () =>
    cabecalhos.map((h) => ({ nome: h.nome.trim(), valor: h.valor })).filter((h) => h.nome || h.valor)

  const conecta = async (e: FormEvent) => {
    e.preventDefault()
    setErro('')
    setOcupado(true)
    try {
      const hs = http && trocaCabecalhos ? listaCabecalhos() : undefined
      const credenciais = {
        ...(token.trim() ? { token: token.trim() } : {}),
        ...(modo?.email && email.trim() ? { email: email.trim() } : {}),
        ...(clienteId.trim() ? { clienteId: clienteId.trim() } : {}),
        ...(clienteSegredo.trim() ? { clienteSegredo: clienteSegredo.trim() } : {}),
      }
      if (reconectar) {
        const r = await api.reconectaConexao(ws, reconectar.id, {
          ...credenciais,
          ...(hs ? { cabecalhos: hs } : {}),
        })
        setFeito(r)
        abreEntrada(r)
        return
      }
      const partes = comando.trim().split(/\s+/).filter(Boolean)
      const autenticacao: NovaConexao['autenticacao'] | undefined =
        como === 'oauth-proprio'
          ? 'oauth'
          : como === 'automatico' || como === 'none' || como === 'token' || como === 'oauth'
            ? como
            : undefined
      const d: NovaConexao = {
        app: modelo?.id ?? 'mcp',
        ...(nome.trim() ? { nome: nome.trim() } : !proprio ? { nome: modelo.nome } : {}),
        agentes: quem,
        ...(proprio || stdio
          ? transporte === 'stdio' || stdio
            ? { transporte: 'stdio' as const, url: partes[0] ?? '', args: partes.slice(1) }
            : { transporte, url: url.trim() }
          : url.trim() && url.trim() !== modelo.url
            ? { url: url.trim() }
            : {}),
        ...(proprio || (autenticacao && autenticacao !== modelo.autenticacao) ? { autenticacao } : {}),
        ...credenciais,
        ...(modo ? { modoToken: modo.id } : {}),
        ...(hs?.length ? { cabecalhos: hs } : {}),
      }
      const r = await api.criaConexao(ws, d)
      setFeito(r)
      abreEntrada(r)
    } catch (x) {
      setErro((x as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  const abreEntrada = (r: Ligacao) => {
    if (!r.entrar) return
    try {
      window.open(r.entrar, '_blank', 'noopener')
    } catch {}
  }

  const nomeApp = modelo?.nome ?? (nome || t('settings.apps.appFallback'))
  const titulo = reconectar
    ? t('settings.apps.title.reconnect', { nome: reconectar.nome })
    : base
      ? t('settings.apps.title.another', { nome: base.nome })
      : proprio
        ? t('settings.apps.title.address')
        : t('settings.apps.title.connect', { nome: modelo.nome })
  const subtitulo = reconectar
    ? reconectar.autenticacao === 'oauth'
      ? t('settings.apps.sub.reopen')
      : t('settings.apps.sub.change')
    : base
      ? t('settings.apps.sub.another')
      : proprio
        ? t('settings.apps.sub.any')
        : modelo.descricao

  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking outside closes; the keyboard closes with Esc
    <div className="fundo-modal" onMouseDown={(e) => e.target === e.currentTarget && fecha()}>
      <dialog open className="modal modal-medio" aria-label={titulo}>
        <header className="modal-topo">
          <IconeApp app={modelo?.id ?? 'mcp'} nome={nome || 'MCP'} tamanho={40} />
          <div>
            <h2>{titulo}</h2>
            <p className="discreto">{subtitulo}</p>
          </div>
          <BotaoIcone icone="x" rotulo={t('settings.apps.close')} onClick={fecha} />
        </header>
        {feito ? (
          <Resultado ligacao={feito} fecha={fecha} />
        ) : (
          <form onSubmit={conecta}>
            <div className="modal-corpo">
              {proprio && !reconectar && !base && (
                <div>
                  <p className="campo-rotulo">{t('settings.apps.where')}</p>
                  <Segmentado
                    rotulo={t('settings.apps.where')}
                    valor={transporte}
                    opcoes={[
                      { valor: 'http', texto: t('settings.apps.where.http') },
                      { valor: 'stdio', texto: t('settings.apps.where.stdio') },
                    ]}
                    muda={(v) => {
                      setTransporte(v)
                      if (v === 'stdio') setComo('none')
                      else setComo('automatico')
                    }}
                  />
                </div>
              )}
              {!reconectar &&
                (proprio || stdio) &&
                (transporte === 'http' && !stdio ? (
                  <Campo rotulo={t('settings.apps.mcpAddress')}>
                    <input
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      required
                      type="url"
                      className="mono"
                      placeholder={t('settings.apps.mcpAddress.placeholder')}
                    />
                  </Campo>
                ) : (
                  <Campo rotulo={t('settings.apps.command')} dica={t('settings.apps.command.hint')}>
                    <input
                      value={comando}
                      onChange={(e) => setComando(e.target.value)}
                      required
                      className="mono"
                      placeholder={t('settings.apps.command.placeholder')}
                    />
                  </Campo>
                ))}
              {(base || (!reconectar && !proprio && !stdio)) && !avancado && (
                <Campo rotulo={t('settings.apps.name')} dica={t('settings.apps.name.hint')}>
                  <input
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    required={Boolean(base)}
                    placeholder={base ? t('settings.apps.name.other', { nome: base.nome }) : modelo?.nome}
                  />
                </Campo>
              )}
              {opcoesComo.length > 1 && (
                <div>
                  <p className="campo-rotulo">{t('settings.apps.howIn')}</p>
                  <Segmentado
                    rotulo={t('settings.apps.howIn')}
                    valor={como}
                    opcoes={opcoesComo}
                    muda={setComo}
                  />
                </div>
              )}
              {como === 'automatico' && !reconectar && (
                <p className="discreto pequeno">{t('settings.apps.autoHint')}</p>
              )}
              {modo?.email && (
                <Campo rotulo={t('settings.apps.accountEmail')}>
                  <input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    type="email"
                    autoComplete="off"
                  />
                </Campo>
              )}
              {precisaToken && (
                <Campo
                  rotulo={modo && !modo.email ? t('settings.apps.key') : t('settings.apps.how.key')}
                  dica={modo?.ajuda ?? modelo?.ajudaToken ?? t('settings.apps.keyHint')}
                >
                  <div className="campo-com-acao">
                    <input
                      value={token}
                      onChange={(e) => setToken(e.target.value)}
                      required={!reconectar}
                      type="password"
                      autoComplete="off"
                      className="mono"
                      placeholder={reconectar ? t('settings.apps.token.placeholder') : undefined}
                    />
                    {modelo?.linkToken && !modo && (
                      <a
                        className="botao botao-secundario botao-p"
                        href={modelo.linkToken}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <Icone nome="externo" tamanho={14} />
                        {t('settings.apps.token.create')}
                      </a>
                    )}
                  </div>
                </Campo>
              )}
              {oauth && (
                <>
                  <p className="discreto pequeno">
                    <Icone nome="cadeado" tamanho={12} className="inline" /> {t('settings.apps.oauth.before')}
                    {nomeApp}
                    {t('settings.apps.oauth.after')}
                  </p>
                  {modelo?.ajudaOauth && !reconectar && (
                    <p className="discreto pequeno">{modelo.ajudaOauth}</p>
                  )}
                  {(modelo?.precisaCliente ||
                    como === 'oauth-proprio' ||
                    (reconectar && como === 'oauth')) && (
                    <details
                      open={Boolean(modelo?.precisaCliente || como === 'oauth-proprio')}
                      className="detalhes-cliente"
                    >
                      <summary>
                        {modelo?.precisaCliente
                          ? t('settings.apps.client.required')
                          : reconectar
                            ? t('settings.apps.client.change')
                            : t('settings.apps.client.own')}
                      </summary>
                      {modelo?.precisaCliente && <p className="discreto pequeno">{modelo.precisaCliente}</p>}
                      <p className="discreto pequeno">
                        {t('settings.apps.client.return')}
                        <code>{`${location.origin}/api/oauth/retorno`}</code>
                      </p>
                      <div className="grade-2">
                        <Campo rotulo={t('settings.apps.client.id')}>
                          <input
                            value={clienteId}
                            onChange={(e) => setClienteId(e.target.value)}
                            required={
                              Boolean(modelo?.precisaCliente || como === 'oauth-proprio') && !reconectar
                            }
                            className="mono"
                          />
                        </Campo>
                        <Campo rotulo={t('settings.apps.client.secret')}>
                          <input
                            value={clienteSegredo}
                            onChange={(e) => setClienteSegredo(e.target.value)}
                            type="password"
                            autoComplete="off"
                            className="mono"
                          />
                        </Campo>
                      </div>
                    </details>
                  )}
                </>
              )}

              {avancado && (
                <section className="avancado-conexao" aria-label={t('settings.apps.advanced.label')}>
                  {!reconectar && (
                    <Campo
                      rotulo={t('settings.apps.name')}
                      dica={proprio ? t('settings.apps.name.hintOwn') : t('settings.apps.name.hint2')}
                    >
                      <input
                        value={nome}
                        onChange={(e) => setNome(e.target.value)}
                        required={Boolean(base)}
                        placeholder={proprio ? t('settings.apps.name.placeholderOwn') : (modelo?.nome ?? '')}
                      />
                    </Campo>
                  )}
                  {!reconectar && !proprio && !stdio && modelo.enderecos && (
                    <div>
                      <p className="campo-rotulo">{t('settings.apps.region')}</p>
                      <Escolha
                        rotulo={t('settings.apps.region')}
                        valor={modelo.enderecos.find((x) => x.url === url)?.url ?? ''}
                        vazio={t('settings.apps.region.own')}
                        cheia
                        opcoes={modelo.enderecos.map((x) => ({ valor: x.url, rotulo: x.rotulo }))}
                        muda={setUrl}
                      />
                    </div>
                  )}
                  {!reconectar && !proprio && !stdio && (
                    <Campo rotulo={t('settings.apps.mcpAddress')} dica={t('settings.apps.address.hint')}>
                      <input
                        value={url}
                        onChange={(e) => setUrl(e.target.value)}
                        type="url"
                        className="mono"
                      />
                    </Campo>
                  )}
                  {http && (
                    <div className="cabecalhos-conexao">
                      <p className="campo-rotulo">{t('settings.apps.headers.title')}</p>
                      <p className="discreto pequeno">{t('settings.apps.headers.hint')}</p>
                      {!trocaCabecalhos ? (
                        <p className="discreto pequeno">
                          {t('settings.apps.headers.sendsToday', {
                            lista:
                              (reconectar?.cabecalhos ?? []).join(', ') || t('settings.apps.headers.none'),
                          })}
                          <button
                            type="button"
                            className="link-botao"
                            onClick={() => setTrocaCabecalhos(true)}
                          >
                            {t('settings.apps.headers.change')}
                          </button>
                        </p>
                      ) : (
                        <>
                          {cabecalhos.length > 0 && (
                            <ul className="lista-cabecalhos">
                              {cabecalhos.map((h, i) => (
                                <li key={h.chave}>
                                  <input
                                    aria-label={t('settings.apps.headers.nameLabel', { n: i + 1 })}
                                    value={h.nome}
                                    placeholder={t('settings.apps.headers.namePlaceholder')}
                                    className="mono"
                                    onChange={(e) =>
                                      setCabecalhos((l) =>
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
                                      setCabecalhos((l) =>
                                        l.map((x) =>
                                          x.chave === h.chave ? { ...x, valor: e.target.value } : x,
                                        ),
                                      )
                                    }
                                  />
                                  <BotaoIcone
                                    icone="x"
                                    rotulo={t('settings.apps.headers.removeLabel', { n: i + 1 })}
                                    onClick={() => setCabecalhos((l) => l.filter((x) => x.chave !== h.chave))}
                                  />
                                </li>
                              ))}
                            </ul>
                          )}
                          <Botao
                            pequeno
                            tipo="secundario"
                            icone="mais"
                            disabled={cabecalhos.length >= 20}
                            onClick={() =>
                              setCabecalhos((l) => [
                                ...l,
                                { chave: Math.max(0, ...l.map((x) => x.chave)) + 1, nome: '', valor: '' },
                              ])
                            }
                          >
                            {t('settings.apps.headers.add')}
                          </Botao>
                        </>
                      )}
                    </div>
                  )}
                </section>
              )}

              {!reconectar && (
                <fieldset className="quem-usa" aria-label={t('settings.apps.who')}>
                  <p className="campo-rotulo">{t('settings.apps.who')}</p>
                  <div className="filtros">
                    {agentes.map((a) => {
                      const sel = quem.includes(a.id)
                      return (
                        <button
                          key={a.id}
                          type="button"
                          aria-pressed={sel}
                          className={`pilula pilula-agente ${sel ? 'sel' : ''}`}
                          onClick={() => setQuem((q) => (sel ? q.filter((x) => x !== a.id) : [...q, a.id]))}
                        >
                          <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={18} /> {a.nome}
                        </button>
                      )
                    })}
                  </div>
                  <p className="discreto pequeno">{t('settings.apps.who.hint', { app: nomeApp })}</p>
                </fieldset>
              )}
            </div>
            <footer className="modal-rodape">
              {(http || !proprio) && (
                <button type="button" className="link-botao" onClick={() => setAvancado((v) => !v)}>
                  <Icone nome="filtro" tamanho={14} className="inline" />{' '}
                  {avancado ? t('settings.apps.advanced.hide') : t('settings.apps.advanced.show')}
                </button>
              )}
              {erro && <span className="erro-texto">{erro}</span>}
              <span className="espaco" />
              <Botao tipo="fantasma" onClick={fecha}>
                {t('settings.apps.cancel')}
              </Botao>
              <Botao tipo="principal" type="submit" icone="tomada" disabled={ocupado}>
                {ocupado
                  ? t('settings.apps.connecting')
                  : reconectar
                    ? oauth
                      ? t('settings.apps.signInAgain')
                      : t('settings.apps.reconnect')
                    : oauth
                      ? t('settings.apps.connectSignIn')
                      : t('settings.apps.connect')}
              </Botao>
            </footer>
          </form>
        )}
      </dialog>
    </div>,
    document.body,
  )
}

function Resultado({ ligacao, fecha }: { ligacao: Ligacao; fecha: () => void }) {
  const { t, plural } = useT()
  const c = useEstado((e) => e.painel?.conexoes.find((x) => x.id === ligacao.conexao.id)) ?? ligacao.conexao
  return (
    <>
      <div className="modal-corpo resultado-conexao">
        {c.estado === 'connected' ? (
          <>
            <Broto cor="vert" estado="replied" tamanho={104} interativo />
            <h3>{t('settings.apps.result.on', { nome: c.nome })}</h3>
            <p className="discreto">
              {plural('settings.apps.result.tools', c.ferramentas.length, { nome: c.nome })}
            </p>
            <ListaFerramentas conexao={c} />
          </>
        ) : ligacao.entrar && c.estado !== 'error' ? (
          <>
            <Broto cor="ouro" estado="waiting" tamanho={104} interativo />
            <h3>{t('settings.apps.result.signIn')}</h3>
            <p className="discreto">{t('settings.apps.result.signInHint', { nome: c.nome })}</p>
            <a className="botao botao-principal" href={ligacao.entrar} target="_blank" rel="noreferrer">
              <Icone nome="link" tamanho={16} /> {t('settings.apps.result.signInButton', { nome: c.nome })}
            </a>
          </>
        ) : (
          <>
            <Broto cor="rose" estado="failed" tamanho={104} interativo />
            <h3>{t('settings.apps.result.failed')}</h3>
            <p className="erro-texto">{c.erro ?? t('settings.apps.result.unknown')}</p>
            <p className="discreto pequeno">{t('settings.apps.result.saved')}</p>
          </>
        )}
      </div>
      <footer className="modal-rodape">
        <span className="espaco" />
        <Botao tipo="principal" onClick={fecha}>
          {t('settings.apps.result.done')}
        </Botao>
      </footer>
    </>
  )
}

export function ListaFerramentas({ conexao }: { conexao: Connection }) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const pode = useEstado((e) => e.painel?.permissoes.includes('apps.conectar') ?? false)
  const [c, setC] = useState(conexao)
  const [todas, setTodas] = useState(false)
  const [marcando, setMarcando] = useState<string | null>(null)
  useQuandoMuda([conexao], () => setC(conexao))
  if (!c.ferramentas.length) return null
  const oficial = officialApp(c)
  const mudaram = c.ferramentas.filter((f) => f.alterada).length
  const marca = async (f: Connection['ferramentas'][number], soLeitura: boolean) => {
    if (!f.impressao) return
    setMarcando(f.nome)
    try {
      setC(await api.marcaLeitura(ws, c.id, f.nome, soLeitura, f.impressao))
    } catch (e) {
      avisa((e as Error).message, { erro: true })
    } finally {
      setMarcando(null)
    }
  }
  const vistas = todas ? c.ferramentas : c.ferramentas.slice(0, 60)
  return (
    <>
      {!oficial && (
        <p className="discreto pequeno">
          {t('settings.apps.tools.unofficial.before')}
          <strong>{t('settings.apps.tools.unofficial.read')}</strong>
          {t('settings.apps.tools.unofficial.after')}
          {pode ? t('settings.apps.tools.markCan') : t('settings.apps.tools.markCannot')}
        </p>
      )}
      {mudaram > 0 && <p className="aviso-linha atencao">{plural('settings.apps.tools.changed', mudaram)}</p>}
      <ul className="lista-ferramentas-app">
        {vistas.map((f) => {
          const leitura = validReading(c, f)
          return (
            <li key={f.nome}>
              <code>{f.nome}</code>
              <span className="discreto">{f.titulo !== f.nome ? f.titulo : f.descricao.split('.')[0]}</span>
              <span className="espaco" />
              {f.alterada && <Etiqueta papel="atencao">{t('settings.apps.tools.tagChanged')}</Etiqueta>}
              {f.destrutiva ? (
                <Etiqueta papel="risco">{t('settings.apps.tools.tagAsk')}</Etiqueta>
              ) : leitura ? (
                <Etiqueta papel="neutro">{t('settings.apps.tools.tagRead')}</Etiqueta>
              ) : (
                <Etiqueta papel="atencao">{t('settings.apps.tools.tagWrite')}</Etiqueta>
              )}
              {pode && f.impressao && !f.destrutiva && (
                <span className="marca-leitura" title={t('settings.apps.tools.countsHint')}>
                  <Interruptor
                    ligado={leitura}
                    rotulo={t('settings.apps.tools.countsLabel', { nome: f.nome })}
                    muda={(v) => marcando === null && void marca(f, v)}
                  />
                </span>
              )}
            </li>
          )
        })}
      </ul>
      {c.ferramentas.length > 60 && !todas && (
        <button type="button" className="link-botao" onClick={() => setTodas(true)}>
          {t('settings.apps.tools.seeAll', { n: c.ferramentas.length })}
        </button>
      )}
    </>
  )
}
