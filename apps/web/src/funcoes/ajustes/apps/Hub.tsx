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
import { api, type EstadoGithubApp } from '../../../cliente/api'
import { vai } from '../../../cliente/rota'
import { useEstado } from '../../../cliente/store'
import { type Chave, t as tg, useT } from '../../../comum/i18n'
import { useCarrega } from '../../../ganchos/carga'
import { useVoltaNoEndereco } from '../../../ganchos/endereco'
import { avisa } from '../../../primitivas/Avisos'
import { Broto } from '../../../primitivas/Broto'
import { Botao, Etiqueta, quando } from '../../../primitivas/base'
import { Escolha } from '../../../primitivas/Escolha'
import { Icone } from '../../../primitivas/Icone'
import { IconeApp } from '../../../primitivas/IconeApp'
import { ConectarApp, ESTADO } from '../Apps'
import { GithubAppDetalhe } from '../GithubSecao'
import { AbasAjustes, TopoAjustes } from '../TopoAjustes'
import { DetalheConexao } from './DetalheConexao'
import { Integracoes } from './Integracoes'
import { RotinaSugerida } from './RotinaSugerida'
import { falhandoMuito, linhaDeUso } from './usos'

export const chaveDe = (c: Connection) => `app:${c.id}`

let catalogoDoServidor: AppCatalog[] | null = null

function useCatalogo(ws: string): AppCatalog[] {
  const [c, setC] = useState<AppCatalog[]>(catalogoDoServidor ?? APPS_CATALOG)
  useCarrega(() => {
    if (catalogoDoServidor) return
    api
      .catalogoApps(ws)
      .then((r) => {
        const doServidor = r.apps.map((a) => APPS_CATALOG.find((x) => x.id === a.id) ?? a)
        catalogoDoServidor = doServidor
        setC(doServidor)
      })
      .catch(() => {})
  }, [ws])
  return c
}

export const semTerminar = (c: Connection) =>
  c.estado === 'new' || c.estado === 'needs-login' || (c.estado === 'error' && c.ferramentas.length === 0)

export const quebrada = (c: Connection) => c.estado === 'error' && c.ferramentas.length > 0

const comAcesso = (agentes: Agent[], c: Connection) =>
  agentes.filter((a) => (a.acessos[chaveDe(c)] ?? 'nenhum') !== 'nenhum')

export const ondeRoda = (c: Connection) => {
  if (c.transporte === 'stdio') return tg('settings.apps.onYourComputer')
  try {
    return new URL(c.url).host
  } catch {
    return c.url
  }
}

function Brotos({ agentes, max = 3 }: { agentes: Agent[]; max?: number }) {
  return (
    <span className="pilha-brotos" aria-hidden="true">
      {agentes.slice(0, max).map((a) => (
        <Broto key={a.id} cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
      ))}
    </span>
  )
}

export function AppsSecao({ sub, id }: { sub?: string | undefined; id?: string | undefined }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const ir = (resto = '') => vai(`/w/${ws}/ajustes/apps${resto}`)
  if (sub === 'loja') return <Loja voltar={() => ir()} />
  if (sub === 'github') return <GithubAppDetalhe voltar={() => ir()} />
  if (sub === 'c' && id) return <DetalheConexao id={id} voltar={() => ir()} />
  const aba = sub === 'acesso' ? 'acesso' : sub === 'integracoes' ? 'integracoes' : 'apps'
  return (
    <>
      <TopoAjustes titulo={t('settings.apps.title')} texto={t('settings.apps.intro')}>
        <Botao tipo="principal" onClick={() => ir('/loja')}>
          {t('settings.apps.connectOne')}
        </Botao>
      </TopoAjustes>
      <AbasAjustes
        rotulo={t('settings.apps.title')}
        atual={aba}
        abas={[
          { chave: 'apps', nome: t('settings.apps.title'), rota: 'apps' },
          { chave: 'integracoes', nome: t('settings.apps.tab.integrations'), rota: 'apps/integracoes' },
          { chave: 'acesso', nome: t('settings.apps.tab.access'), rota: 'apps/acesso' },
        ]}
      />
      {aba === 'apps' ? (
        <Conectados ir={ir} />
      ) : aba === 'integracoes' ? (
        <Integracoes />
      ) : (
        <AcessoDosAgentes />
      )}
    </>
  )
}

function Conectados({ ir }: { ir: (resto?: string) => void }) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const conexoes = useEstado((e) => e.painel?.conexoes) ?? []
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [github, setGithub] = useState<EstadoGithubApp | null>(null)
  const [proprio, setProprio] = useState(false)
  const [usos, setUsos] = useState<Record<string, UsageSummary>>({})
  const qtas = conexoes.length
  useCarrega(
    (vivo) =>
      api
        .usosDasConexoes(ws)
        .then((u) => vivo() && setUsos(u))
        .catch(() => vivo() && setUsos({})),
    [ws, qtas],
  )
  useCarrega(
    () =>
      api
        .githubApp(ws)
        .then(setGithub)
        .catch(() => setGithub(null)),
    [ws],
  )
  const [volta] = useState(() => {
    try {
      const q = new URLSearchParams(location.search)
      return { conectado: q.get('conectado'), erro: q.get('erro') }
    } catch {
      return { conectado: null, erro: null }
    }
  })
  useVoltaNoEndereco(() => Boolean(volta.conectado || volta.erro))
  const aviso = volta.conectado
    ? { papel: 'pronto', texto: t('settings.apps.connectedOk') }
    : volta.erro
      ? { papel: 'erro', texto: t('settings.apps.signinFailed', { erro: volta.erro }) }
      : null
  const recemConectada = volta.conectado ? (conexoes.find((c) => c.id === volta.conectado) ?? null) : null
  const catalogo = useCatalogo(ws)
  const vitrine = catalogo.filter((a) => a.destaque && !conexoes.some((c) => c.app === a.id)).slice(0, 4)
  const githubFalta = github && github.estado !== 'instalado'
  const pendentes = conexoes.filter(semTerminar)
  const quebradas = conexoes.filter(quebrada)
  const prontas = conexoes.filter((c) => !semTerminar(c) && !quebrada(c))
  const [testando, setTestando] = useState<string | null>(null)
  const testa = async (c: Connection) => {
    setTestando(c.id)
    try {
      const { conexao: d } = await api.testaConexao(ws, c.id)
      const ok = d.estado === 'connected'
      avisa(
        ok
          ? t('settings.apps.backWorking', { nome: c.nome })
          : (d.erro ?? t('settings.apps.stillDown', { nome: c.nome })),
        { erro: !ok },
      )
    } catch (e) {
      avisa((e as Error).message, { erro: true })
    } finally {
      setTestando(null)
    }
  }
  const [terminando, setTerminando] = useState<string | null>(null)
  const [entrarEm, setEntrarEm] = useState<Record<string, string>>({})
  const termina = async (c: Connection) => {
    setTerminando(c.id)
    try {
      const r = await api.testaConexao(ws, c.id)
      if (r.entrar) {
        setEntrarEm((x) => ({ ...x, [c.id]: r.entrar as string }))
        try {
          window.open(r.entrar, '_blank', 'noopener')
        } catch {}
      }
    } catch {
    } finally {
      setTerminando(null)
    }
  }

  return (
    <>
      {aviso && <p className={`papel-texto-${aviso.papel} margem-baixo`}>{aviso.texto}</p>}
      {(githubFalta || pendentes.length > 0) && (
        <section className="grupo-apps">
          <h3>{t('settings.apps.setup.title')}</h3>
          <ul className="lista-apps">
            {pendentes.map((c) => (
              <li key={c.id} className="linha-conta">
                <IconeApp app={c.app} nome={c.nome} />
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
                  {entrarEm[c.id] && (
                    <a className="item-sub" href={entrarEm[c.id]} target="_blank" rel="noreferrer">
                      {t('settings.apps.setup.openSignin')}
                    </a>
                  )}
                </span>
                <Botao pequeno tipo="principal" disabled={terminando === c.id} onClick={() => termina(c)}>
                  {terminando === c.id
                    ? t('settings.apps.setup.opening')
                    : c.autenticacao === 'oauth'
                      ? t('settings.apps.setup.signin')
                      : t('settings.apps.setup.retry')}
                </Botao>
                <button
                  type="button"
                  className="botao-icone"
                  aria-label={t('settings.apps.open', { nome: c.nome })}
                  onClick={() => ir(`/c/${c.id}`)}
                >
                  <Icone nome="direita" tamanho={16} />
                </button>
              </li>
            ))}
          </ul>
          {githubFalta && (
            <button type="button" className="linha-app" onClick={() => ir('/github')}>
              <IconeApp app="github" nome="GitHub" />
              <span className="item-textos">
                <span className="item-nome">{t('settings.apps.github.title')}</span>
                <span className="item-sub papel-texto-atencao">
                  {github.estado === 'criado'
                    ? t('settings.apps.github.needsInstall')
                    : t('settings.apps.github.notCreated')}
                </span>
              </span>
              <span className="botao botao-secundario botao-p">
                {github.estado === 'criado'
                  ? t('settings.apps.github.install')
                  : t('settings.apps.github.create')}
              </span>
              <Icone nome="direita" tamanho={16} />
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
                <IconeApp app={c.app} nome={c.nome} />
                <span className="item-textos">
                  <span className="item-nome">{c.nome}</span>
                  <span className="item-sub papel-texto-erro">
                    {c.erro ?? t('settings.apps.broken.stopped')}
                  </span>
                </span>
                <Botao pequeno disabled={testando === c.id} onClick={() => testa(c)}>
                  {testando === c.id
                    ? t('settings.apps.broken.testing')
                    : t('settings.apps.broken.testAgain')}
                </Botao>
                {c.autenticacao === 'oauth' && (
                  <Botao pequeno tipo="principal" disabled={terminando === c.id} onClick={() => termina(c)}>
                    {t('settings.apps.broken.signinAgain')}
                  </Botao>
                )}
                <button
                  type="button"
                  className="botao-icone"
                  aria-label={t('settings.apps.open', { nome: c.nome })}
                  onClick={() => ir(`/c/${c.id}`)}
                >
                  <Icone nome="direita" tamanho={16} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grupo-apps">
        <h3>{t('settings.apps.connected.title')}</h3>
        {prontas.length === 0 ? (
          <div className="vazio-apps">
            <p className="discreto">{t('settings.apps.connected.empty')}</p>
            <Botao pequeno icone="mais" onClick={() => ir('/loja')}>
              {t('settings.apps.connected.connectOne')}
            </Botao>
          </div>
        ) : (
          <ul className="lista-apps">
            {prontas.map((c) => {
              const quem = comAcesso(agentes, c)
              const info = ESTADO[c.estado]
              return (
                <li key={c.id}>
                  <button type="button" className="linha-app" onClick={() => ir(`/c/${c.id}`)}>
                    <IconeApp app={c.app} nome={c.nome} />
                    <span className="item-textos">
                      <span className="item-nome">
                        {c.nome}
                        {c.estado !== 'connected' && <Etiqueta papel={info.papel}>{info.texto}</Etiqueta>}
                      </span>
                      <span className="item-sub">
                        {ondeRoda(c)} · {plural('settings.apps.tools', c.ferramentas.length)}
                      </span>
                      <span className={`item-sub ${falhandoMuito(usos[c.id]) ? 'papel-texto-atencao' : ''}`}>
                        {linhaDeUso(usos[c.id], quando)}
                      </span>
                    </span>
                    <Brotos agentes={quem} />
                    <span className="item-sub quem-usa-contagem">
                      {quem.length === 0
                        ? t('settings.apps.agents.none')
                        : plural('settings.apps.agents', quem.length)}
                    </span>
                    <Icone nome="direita" tamanho={16} />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        <p className="discreto pequeno">
          {t('settings.apps.missing')}{' '}
          <button type="button" className="link-botao" onClick={() => setProprio(true)}>
            {t('settings.apps.byAddress')}
          </button>
        </p>
      </section>
      {recemConectada && <RotinaSugerida conexao={recemConectada} />}
      {proprio && <ConectarApp app="mcp" fecha={() => setProprio(false)} />}
      <section className="grupo-apps">
        <div className="linha">
          <h3>{t('settings.apps.suggestions')}</h3>
          <span className="espaco" />
          <button type="button" className="link-botao" onClick={() => ir('/loja')}>
            {t('settings.apps.seeAll', { n: catalogo.length })}
          </button>
        </div>
        <ul className="apps-sugeridos">
          {vitrine.map((a) => (
            <li key={a.id}>
              <IconeApp app={a.id} nome={a.nome} tamanho={32} />
              <span className="item-textos">
                <span className="item-nome">{a.nome}</span>
                <span className="item-sub">{a.descricao}</span>
              </span>
              <Botao pequeno onClick={() => ir('/loja')}>
                {t('settings.apps.connect')}
              </Botao>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

export const OPCOES_ACESSO: { valor: Access; chave: Chave }[] = [
  { valor: 'nenhum', chave: 'settings.apps.access.none' },
  { valor: 'ler', chave: 'settings.apps.access.read' },
  { valor: 'escrever', chave: 'settings.apps.access.write' },
]

function AcessoDosAgentes() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const conexoes = useEstado((e) => e.painel?.conexoes) ?? []
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const [erro, setErro] = useState('')
  const muda = async (a: Agent, c: Connection, v: Access) => {
    setErro('')
    try {
      await api.mudaAgente(ws, a.id, { acessos: { ...a.acessos, [chaveDe(c)]: v } })
    } catch (e) {
      setErro((e as Error).message)
    }
  }
  if (!conexoes.length) return <p className="discreto">{t('settings.apps.access.empty')}</p>
  return (
    <section className="grupo-apps">
      <p className="discreto pequeno">{t('settings.apps.access.hint')}</p>
      {erro && (
        <p className="erro-texto pequeno" role="alert">
          {erro}
        </p>
      )}
      <section className="matriz-acesso" aria-label={t('settings.apps.access.matrix')}>
        <table>
          <thead>
            <tr>
              <th scope="col">{t('settings.apps.access.agent')}</th>
              {conexoes.map((c) => (
                <th key={c.id} scope="col">
                  <span className="matriz-app">
                    <IconeApp app={c.app} nome={c.nome} tamanho={22} />
                    {c.nome}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {agentes.map((a) => (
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
                {conexoes.map((c) => {
                  const v = a.acessos[chaveDe(c)] ?? 'nenhum'
                  return (
                    <td key={c.id} className={`acesso-${v}`}>
                      <Escolha<Access>
                        rotulo={t('settings.apps.access.cell', { agente: a.nome, app: c.nome })}
                        tamanho="p"
                        variante="fantasma"
                        valor={v}
                        opcoes={OPCOES_ACESSO.map((o) => ({ valor: o.valor, rotulo: t(o.chave) }))}
                        muda={(x) => muda(a, c, x)}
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

export function Voltar({ voltar, texto }: { voltar: () => void; texto?: string }) {
  const { t } = useT()
  return (
    <button type="button" className="link-voltar" onClick={voltar}>
      <Icone nome="esquerda" tamanho={14} /> {texto ?? t('settings.apps.title')}
    </button>
  )
}

type Prateleira = 'destaques' | AppCategory

function Loja({ voltar }: { voltar: () => void }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const conexoes = useEstado((e) => e.painel?.conexoes) ?? []
  const [aba, setAba] = useState<Prateleira>('destaques')
  const [busca, setBusca] = useState('')
  const [conectar, setConectar] = useState<string | null>(null)
  const catalogo = useCatalogo(ws)
  const categorias = APP_CATEGORIES.filter((c) => catalogo.some((a) => a.categoria === c.id))
  const termo = busca.trim().toLowerCase()
  const achados = termo
    ? catalogo.filter((a) => `${a.nome} ${a.descricao}`.toLowerCase().includes(termo))
    : []
  const abre = (app: string) => {
    const ja = conexoes.find((c) => c.app === app)
    if (ja) vai(`/w/${ws}/ajustes/apps/c/${ja.id}`)
    else setConectar(app)
  }
  const destaques = catalogo.filter((a) => a.destaque)

  return (
    <>
      <Voltar voltar={voltar} />
      <header className="loja-topo">
        <h2>{t('settings.apps.store.title')}</h2>
        <span className="espaco" />
        <label className="busca-loja">
          <Icone nome="busca" tamanho={14} />
          <input
            aria-label={t('settings.apps.store.searchLabel')}
            placeholder={t('settings.apps.store.searchPlaceholder')}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
      </header>
      {!termo && (
        <nav className="abas-pagina" aria-label={t('settings.apps.store.shelves')}>
          {[{ id: 'destaques' as Prateleira, nome: t('settings.apps.store.featured') }, ...categorias].map(
            (c) => (
              <button
                key={c.id}
                type="button"
                className={aba === c.id ? 'sel' : ''}
                aria-current={aba === c.id ? 'page' : undefined}
                onClick={() => setAba(c.id)}
              >
                {c.nome}
              </button>
            ),
          )}
        </nav>
      )}

      {termo ? (
        achados.length ? (
          <ListaLoja apps={achados.map((a) => a.id)} abre={abre} />
        ) : (
          <p className="discreto">{t('settings.apps.store.nothing', { termo: busca.trim() })}</p>
        )
      ) : aba === 'destaques' ? (
        <>
          <div className="vitrine">
            {destaques.map((a, i) => (
              <button
                key={a.id}
                type="button"
                className={`vitrine-cartao ${i === 0 ? 'grande' : ''}`}
                style={{ '--cor-app': a.cor } as never}
                onClick={() => abre(a.id)}
              >
                <IconeApp app={a.id} nome={a.nome} tamanho={i === 0 ? 56 : 40} />
                <span className="item-textos">
                  <strong>{a.nome}</strong>
                  <span className="item-sub">{a.descricao}</span>
                </span>
                {conexoes.some((c) => c.app === a.id && !semTerminar(c)) && (
                  <Etiqueta papel="pronto">{t('settings.apps.store.badge')}</Etiqueta>
                )}
              </button>
            ))}
          </div>
          {categorias.map((c) => {
            const apps = catalogo.filter((a) => a.categoria === c.id)
            return (
              <section key={c.id} className="grupo-apps">
                <div className="linha">
                  <h3>{c.nome}</h3>
                  <span className="espaco" />
                  {apps.length > 4 && (
                    <button type="button" className="link-botao pequeno" onClick={() => setAba(c.id)}>
                      {t('settings.apps.store.seeAll')}
                    </button>
                  )}
                </div>
                <ListaLoja apps={apps.slice(0, 4).map((a) => a.id)} abre={abre} />
              </section>
            )
          })}
        </>
      ) : (
        <ListaLoja apps={catalogo.filter((a) => a.categoria === aba).map((a) => a.id)} abre={abre} />
      )}

      <section className="grupo-apps">
        <button type="button" className="linha-app" onClick={() => setConectar('mcp')}>
          <IconeApp app="mcp" nome="MCP" />
          <span className="item-textos">
            <span className="item-nome">{t('settings.apps.store.customMcp')}</span>
            <span className="item-sub">{t('settings.apps.store.customMcpHint')}</span>
          </span>
          <Icone nome="direita" tamanho={16} />
        </button>
      </section>
      {conectar && <ConectarApp app={conectar} fecha={() => setConectar(null)} />}
    </>
  )
}

function ListaLoja({ apps, abre }: { apps: string[]; abre: (app: string) => void }) {
  const { t } = useT()
  const conexoes = useEstado((e) => e.painel?.conexoes) ?? []
  return (
    <ul className="lista-loja">
      {apps.map((id) => {
        const a = APPS_CATALOG.find((x) => x.id === id)
        if (!a) return null
        const conectado = conexoes.some((c) => c.app === a.id && !semTerminar(c))
        return (
          <li key={a.id}>
            <button type="button" className="linha-app" onClick={() => abre(a.id)}>
              <IconeApp app={a.id} nome={a.nome} />
              <span className="item-textos">
                <span className="item-nome">
                  {a.nome}{' '}
                  <span className="chip-mcp">
                    {a.transporte === 'stdio' ? t('settings.apps.store.local') : 'MCP'}
                  </span>
                </span>
                <span className="item-sub">{a.descricao}</span>
              </span>
              {conectado && (
                <span className="papel-texto-pronto pequeno">{t('settings.apps.store.connectedLabel')}</span>
              )}
              <Icone nome="direita" tamanho={16} />
            </button>
          </li>
        )
      })}
    </ul>
  )
}
