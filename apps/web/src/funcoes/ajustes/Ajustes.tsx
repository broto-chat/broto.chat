import { themeAccent, workspaceColors } from '@broto/tokens'
import { cost, type Permission, screenLocale, symbolOfId, WORKSPACE_SHAPES } from '@broto/types'
import { type CSSProperties, useMemo, useState } from 'react'
import { api, type UsoDia } from '../../cliente/api'
import { vai } from '../../cliente/rota'
import { useEstado } from '../../cliente/store'
import { type Chave, useT } from '../../comum/i18n'
import { nomeDoModelo } from '../../comum/Modelo'
import { PERMISSAO_DA_SECAO } from '../../comum/permissoesDasSecoes'
import { useCarrega } from '../../ganchos/carga'
import { Broto } from '../../primitivas/Broto'
import { Botao, Segmentado } from '../../primitivas/base'
import { Escolha } from '../../primitivas/Escolha'
import { Icone, type NomeIcone } from '../../primitivas/Icone'
import { codigoDoPerfil, EscolheIcone, lePerfil } from '../../primitivas/IconePerfil'
import { Linha } from '../../primitivas/Linha'
import { MarcaWorkspace } from '../../primitivas/MarcaWorkspace'
import { PaginaComNav } from '../../primitivas/Pagina'
import { AutonomiaSecao } from './AutonomiaSecao'
import { useAjustaWorkspace } from './ajustaWorkspace'
import { AppsSecao } from './apps/Hub'
import { CargosSecao } from './Cargos'
import { ComputadorSecao, ponteDoApp } from './Computador'
import { AparenciaSecao, ContaSecao, fotoPequena, NotificacoesSecao, WorkspaceSecao } from './Conta'
import { HistoricoSecao } from './HistoricoSecao'
import { IaSecao } from './ia/IaEUso'
import { buscaAjustes } from './indiceDeAjustes'
import { MaquinasSecao } from './Maquinas'
import { CofreSecao } from './maquinas/Cofre'
import { OndeRoda } from './OndeRoda'
import { PadroesDosAgentes } from './PadroesDosAgentes'
import { PessoasSecao } from './PessoasSecao'
import { SsoSecao } from './SsoSecao'
import { ServidorSecao, useAtualizacaoServidor } from './servidor/Atualizacao'
import { TimeSecao } from './TimeSecao'
import { Auditoria, baixaCsv, curto, PrecosProprios, rotuloDia, TetoDoMes } from './UsoSecao'
import { VersaoNoRodape } from './VersaoNoRodape'
import { VisaoGeral } from './VisaoGeral'

type ItemDeGrupo = [string, Chave, NomeIcone]

const GRUPOS: { titulo: Chave; itens: ItemDeGrupo[] }[] = [
  {
    titulo: 'settings.nav.you',
    itens: [
      ['conta', 'settings.nav.account', 'usuario'],
      ['aparencia', 'settings.nav.appearance', 'ajustes2'],
      ['notificacoes', 'settings.nav.notifications', 'sino'],
    ],
  },
  {
    titulo: 'settings.nav.agents',
    itens: [
      ['comportamento', 'settings.nav.behavior', 'bot'],
      ['autonomia', 'settings.nav.autonomy', 'escudo'],
      ['ia', 'settings.nav.ai', 'chip'],
      ['apps', 'settings.nav.apps', 'grade'],
      ['maquinas', 'settings.nav.machines', 'computador'],
      ['cofre', 'settings.nav.vault', 'cadeado'],
    ],
  },
  {
    titulo: 'settings.nav.team',
    itens: [
      ['inicio', 'settings.nav.overview', 'grafico'],
      ['workspace', 'settings.nav.workspace', 'inicio'],
      ['pessoas', 'settings.nav.people', 'pessoas'],
      ['sso', 'settings.nav.sso', 'globo'],
      ['historico', 'settings.nav.history', 'relogio'],
      ['time', 'settings.nav.importExport', 'download'],
    ],
  },
]

const PRECISA = PERMISSAO_DA_SECAO

const ANTIGAS: Record<string, [string, string?]> = {
  geral: ['workspace'],
  claude: ['ia', 'claude'],
  agentes: ['comportamento'],
  autonomia: ['comportamento', 'autonomia'],
  uso: ['ia', 'uso'],
  provedores: ['ia'],
  contas: ['ia'],
}

function SemAcesso() {
  const { t } = useT()
  return (
    <div className="vazio-ajustes">
      <h2>{t('settings.noAccess.title')}</h2>
      <p className="discreto">{t('settings.noAccess.hint')}</p>
    </div>
  )
}

export function Ajustes({
  secao: pedida,
  raiz = false,
  sub: subPedida,
  id,
}: {
  secao: string
  raiz?: boolean
  sub?: string | undefined
  id?: string | undefined
}) {
  const { t } = useT()
  const [secao, sub = subPedida]: [string, string?] = ANTIGAS[pedida] ?? [pedida]
  const ws = useEstado((e) => e.ws) as string
  const perms = useEstado((e) => e.painel?.permissoes) ?? []
  const pode = (k: string) => !PRECISA[k] || perms.includes(PRECISA[k] as Permission)
  const servidor = useAtualizacaoServidor().estado
  const comServidor = !!servidor && servidor.modo !== 'nenhum'
  const [termo, setTermo] = useState('')
  const podeAbrir = (caminho: string) =>
    pode(caminho.split('/')[0] as string) &&
    pode(caminho) &&
    (caminho !== 'servidor' || comServidor) &&
    (caminho !== 'computador' || Boolean(ponteDoApp()))
  const achados = buscaAjustes(termo, podeAbrir)
  const noMenu =
    secao === 'comportamento' && sub === 'autonomia'
      ? 'autonomia'
      : secao === 'ia' && sub === 'claude'
        ? 'claude'
        : secao === 'cargos'
          ? 'pessoas'
          : secao === 'auditoria'
            ? 'historico'
            : secao
  return (
    <PaginaComNav
      titulo={t('settings.page.title')}
      antes={
        <button type="button" className="ajustes-volta" onClick={() => vai(`/w/${ws}`)}>
          <Icone nome="esquerda" tamanho={15} />
          {t('settings.page.backToTeam')}
        </button>
      }
      rodape={<VersaoNoRodape />}
      topo={
        <label className="busca-ajustes-caixa">
          <Icone nome="busca" tamanho={15} />
          <input
            className="busca-ajustes"
            type="search"
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setTermo('')
              if (e.key === 'Enter' && achados[0]) {
                vai(`/w/${ws}/ajustes/${achados[0].caminho}`)
                setTermo('')
              }
            }}
            placeholder={t('settings.page.searchPlaceholder')}
            aria-label={t('settings.page.searchPlaceholder')}
          />
        </label>
      }
      atual={noMenu}
      raiz={raiz}
      ir={(k) => {
        setTermo('')
        vai(`/w/${ws}/ajustes/${k}`)
      }}
      voltar={() => vai(`/w/${ws}/ajustes`)}
      grupos={[
        ...GRUPOS,
        {
          titulo: 'settings.nav.advanced' as Chave,
          itens: [
            ['claude', 'settings.nav.claude', 'terminal'],
            ['onde', 'settings.nav.whereBrotoRuns', 'globo'],
            ...(comServidor
              ? ([['servidor', 'settings.nav.server', 'servidor']] satisfies ItemDeGrupo[])
              : []),
            ...(ponteDoApp()
              ? ([['computador', 'settings.nav.thisComputer', 'notebook']] satisfies ItemDeGrupo[])
              : []),
          ] as ItemDeGrupo[],
        },
      ]
        .map((g) => ({
          titulo: t(g.titulo),
          itens: g.itens
            .filter(([k]) => pode(k === 'autonomia' ? 'comportamento' : k === 'claude' ? 'ia' : k))
            .map(([k, nome, i]) => ({ chave: k, rotulo: t(nome), icone: i })),
        }))
        .flatMap((g) => (termo.trim() ? [] : [g]))
        .concat(
          termo.trim()
            ? [
                {
                  titulo: achados.length ? t('settings.page.found') : t('settings.page.nothingFound'),
                  itens: achados.map((a) => ({
                    chave: a.caminho,
                    rotulo: t(a.titulo),
                    icone: 'filtro' as const,
                  })),
                },
              ]
            : [],
        )}
    >
      <div className="ajustes-conteudo">
        {(!pode(secao) || (secao === 'ia' && sub === 'uso' && !pode('ia/uso'))) && <SemAcesso />}
        {!pode(secao) || (secao === 'ia' && sub === 'uso' && !pode('ia/uso')) ? null : (
          <>
            {secao === 'conta' && <ContaSecao />}
            {secao === 'aparencia' && <AparenciaSecao />}
            {secao === 'notificacoes' && <NotificacoesSecao />}
            {secao === 'inicio' && <VisaoGeral />}
            {secao === 'onde' && <OndeRoda />}
            {secao === 'workspace' && (
              <>
                <Geral />
                <WorkspaceSecao />
              </>
            )}
            {secao === 'comportamento' && (sub === 'autonomia' ? <AutonomiaSecao /> : <PadroesDosAgentes />)}
            {(secao === 'ia' || secao === 'claude') && <IaSecao sub={secao === 'claude' ? 'claude' : sub} />}
            {secao === 'apps' && <AppsSecao sub={sub} id={id} />}
            {secao === 'github' && <AppsSecao sub="github" />}
            {secao === 'maquinas' && <MaquinasSecao />}
            {secao === 'cofre' && <CofreSecao />}
            {secao === 'time' && <TimeSecao />}
            {secao === 'pessoas' && <PessoasSecao aba={sub === 'convites' ? 'convites' : 'pessoas'} />}
            {secao === 'cargos' && <CargosSecao />}
            {secao === 'sso' && <SsoSecao />}
            {secao === 'historico' && <HistoricoSecao />}
            {secao === 'auditoria' && <Auditoria />}
            {secao === 'computador' && <ComputadorSecao />}
            {secao === 'servidor' && <ServidorSecao />}
          </>
        )}
      </div>
    </PaginaComNav>
  )
}

const NOME_FUSO: Record<string, Chave> = {
  'America/Sao_Paulo': 'settings.tz.saoPaulo',
  'America/Maceio': 'settings.tz.maceio',
  'America/Manaus': 'settings.tz.manaus',
  'America/Fortaleza': 'settings.tz.fortaleza',
  'America/Belem': 'settings.tz.belem',
  'America/Cuiaba': 'settings.tz.cuiaba',
  'America/Rio_Branco': 'settings.tz.rioBranco',
  'America/Noronha': 'settings.tz.noronha',
  'Europe/Lisbon': 'settings.tz.lisbon',
  UTC: 'settings.tz.utc',
}

function EscolhaCor({
  valor,
  desativado,
  muda,
}: {
  valor: string | null
  desativado: boolean
  muda: (cor: string | null) => void
}) {
  const { t } = useT()
  const atual = valor ?? workspaceColors[0].hex
  return (
    <div className="escolha-cor" role="radiogroup" aria-label={t('settings.identity.colorLabel')}>
      {workspaceColors.map((c, i) => {
        const marcada = atual === c.hex
        return (
          // biome-ignore lint/a11y/useSemanticElements: our own color swatch; the native radio does not show the color
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={marcada}
            aria-label={i === 0 ? t('settings.identity.default', { nome: c.nome }) : c.nome}
            title={i === 0 ? t('settings.identity.default', { nome: c.nome }) : c.nome}
            disabled={desativado}
            className={`amostra-cor ${marcada ? 'marcada' : ''}`}
            style={tinta(c.hex)}
            onClick={() => !marcada && muda(i === 0 ? null : c.hex)}
          >
            {marcada && <Icone nome="ok" tamanho={13} />}
          </button>
        )
      })}
    </div>
  )
}

const tinta = (hex: string) => {
  const t = themeAccent(hex, temaAtual())
  return { '--cor': t.acento, '--sobre-cor': t.sobreAcento } as CSSProperties
}

function temaAtual(): 'claro' | 'escuro' {
  const t = document.documentElement.getAttribute('data-tema')
  if (t === 'claro' || t === 'escuro') return t
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches
    ? 'claro'
    : 'escuro'
}

function Geral() {
  const { t } = useT()
  const painel = useEstado((e) => e.painel)
  const [nome, setNome] = useState(painel?.workspace.nome ?? '')
  const [erro, setErro] = useState('')
  const [escolhendoSimbolo, setEscolhendoSimbolo] = useState(false)
  if (!painel) return null
  const ws = painel.workspace
  const pode = painel.permissoes.includes('workspace.ajustes')
  const ajusta = useAjustaWorkspace(setErro)
  const nomeDoFuso = (f: string) => {
    const chave = NOME_FUSO[f]
    return chave ? t(chave) : f
  }
  return (
    <>
      <header className="ajustes-topo">
        <h2>{t('settings.identity.title')}</h2>
        <p className="discreto">{t('settings.identity.hint')}</p>
      </header>
      {!pode && <p className="aviso-linha atencao">{t('settings.identity.noPermission')}</p>}
      {erro && <p className="erro-texto">{erro}</p>}
      <section className="grupo-ajustes">
        <h3>{t('settings.identity.section')}</h3>
        <div className="lista-ajustes">
          <Linha titulo={t('settings.identity.name.title')} texto={t('settings.identity.name.hint')}>
            <form
              className="linha"
              onSubmit={(e) => {
                e.preventDefault()
                ajusta({ nome }, t('settings.identity.name.changed', { nome }), { nome: ws.nome })
              }}
            >
              <input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                disabled={!pode}
                aria-label={t('settings.identity.name.title')}
              />
              {nome !== ws.nome && (
                <Botao pequeno type="submit">
                  {t('settings.identity.save')}
                </Botao>
              )}
            </form>
          </Linha>
          <Linha titulo={t('settings.identity.logo.title')} texto={t('settings.identity.logo.hint')}>
            <span className="linha">
              <MarcaWorkspace id={ws.id} simbolo={ws.ajustes.simbolo} logo={ws.ajustes.logo} tamanho={40} />
              {pode && (
                <label className="botao botao-secundario botao-p arquivo-escolhe">
                  {ws.ajustes.logo ? t('settings.identity.logo.replace') : t('settings.identity.logo.upload')}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={async (e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      if (f)
                        ajusta(
                          { ajustes: { logo: await fotoPequena(f, 128, 'image/png') } },
                          t('settings.identity.logo.changed'),
                          {
                            ajustes: { logo: ws.ajustes.logo ?? null },
                          },
                        )
                    }}
                  />
                </label>
              )}
              {pode && ws.ajustes.logo && (
                <Botao
                  pequeno
                  tipo="fantasma"
                  onClick={() =>
                    ajusta({ ajustes: { logo: null } }, t('settings.identity.logo.removed'), {
                      ajustes: { logo: ws.ajustes.logo },
                    })
                  }
                >
                  {t('settings.identity.logo.remove')}
                </Botao>
              )}
            </span>
          </Linha>
          <Linha
            titulo={t('settings.identity.symbol.title')}
            texto={ws.ajustes.logo ? t('settings.identity.symbol.kept') : t('settings.identity.symbol.shown')}
          >
            <span className="linha">
              <MarcaWorkspace id={ws.id} simbolo={ws.ajustes.simbolo} tamanho={40} />
              {pode && (
                <Botao pequeno onClick={() => setEscolhendoSimbolo(true)}>
                  {t('settings.identity.symbol.replace')}
                </Botao>
              )}
            </span>
          </Linha>
          {escolhendoSimbolo && (
            <EscolheIcone
              titulo={t('settings.identity.symbol.pick')}
              atual={lePerfil(ws.ajustes.simbolo) ?? symbolOfId(ws.id)}
              formas={WORKSPACE_SHAPES}
              fecha={() => setEscolhendoSimbolo(false)}
              salva={(i) => {
                setEscolhendoSimbolo(false)
                ajusta({ ajustes: { simbolo: codigoDoPerfil(i) } }, t('settings.identity.symbol.changed'), {
                  ajustes: { simbolo: ws.ajustes.simbolo ?? null },
                })
              }}
            />
          )}
          <Linha titulo={t('settings.identity.color.title')} texto={t('settings.identity.color.hint')}>
            <EscolhaCor
              valor={ws.ajustes.cor ?? null}
              desativado={!pode}
              muda={(cor) =>
                ajusta({ ajustes: { cor } }, t('settings.identity.color.changed'), {
                  ajustes: { cor: ws.ajustes.cor ?? null },
                })
              }
            />
          </Linha>
          <Linha titulo={t('settings.identity.tz.title')} texto={t('settings.identity.tz.hint')}>
            <Escolha
              rotulo={t('settings.identity.tz.title')}
              desativado={!pode}
              valor={ws.ajustes.fuso}
              opcoes={[
                'America/Sao_Paulo',
                'America/Maceio',
                'America/Manaus',
                'America/Fortaleza',
                'America/Belem',
                'America/Cuiaba',
                'America/Rio_Branco',
                'America/Noronha',
                'Europe/Lisbon',
                'UTC',
              ].map((f) => ({ valor: f, rotulo: nomeDoFuso(f) }))}
              muda={(f) =>
                ajusta({ ajustes: { fuso: f } }, t('settings.identity.tz.changed', { fuso: nomeDoFuso(f) }), {
                  ajustes: { fuso: ws.ajustes.fuso },
                })
              }
            />
          </Linha>
        </div>
      </section>
    </>
  )
}

export function Uso({ semTopo = false }: { semTopo?: boolean } = {}) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const painel = useEstado((e) => e.painel)
  const agentes = useEstado((e) => e.painel?.agentes) ?? []
  const precos = painel?.workspace.ajustes.precos ?? {}
  const [dias, setDias] = useState(7)
  const [uso, setUso] = useState<Awaited<ReturnType<typeof api.uso>>>([])
  const [diario, setDiario] = useState<UsoDia[]>([])
  useCarrega(() => {
    api
      .uso(ws, dias)
      .then(setUso)
      .catch(() => {})
    api
      .usoDiario(ws, dias)
      .then(setDiario)
      .catch(() => {})
  }, [ws, dias])
  const agenteDe = (id: string) => agentes.find((x) => x.id === id)
  const custoDe = (agenteId: string, entrada: number, saida: number) => {
    const a = agenteDe(agenteId)
    return a ? cost(a.provedor, a.modelo, entrada, saida, precos) : null
  }
  const total = uso.reduce((s, u) => s + u.entrada + u.saida, 0)
  const execucoes = uso.reduce((s, u) => s + u.execucoes, 0)
  const custos = uso.map((u) => custoDe(u.agenteId, u.entrada, u.saida))
  const custoTotal = custos.reduce<number>((s, c) => s + (c ?? 0), 0)
  const semPreco = custos.some((c) => c === null)
  const nenhumPreco = custos.length > 0 && custos.every((c) => c === null)
  const locais = uso
    .filter((u) => {
      const a = agenteDe(u.agenteId)
      return a && (a.provedor === 'ollama' || a.provedor === 'demo')
    })
    .reduce((s, u) => s + u.execucoes, 0)

  const pontos = useMemo(() => {
    const porDia = new Map<string, number>()
    for (const d of diario) porDia.set(d.dia, (porDia.get(d.dia) ?? 0) + d.entrada + d.saida)
    const lista: { dia: string; valor: number }[] = []
    const hoje = new Date()
    for (let i = Math.max(dias, 1) - 1; i >= 0; i--) {
      const d = new Date(hoje)
      d.setDate(hoje.getDate() - i)
      const chave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      lista.push({ dia: chave, valor: porDia.get(chave) ?? 0 })
    }
    return lista
  }, [diario, dias])
  const maior = Math.max(1, ...pontos.map((p) => p.valor))
  const dinheiro = (v: number) =>
    v.toLocaleString(screenLocale(), {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })

  return (
    <>
      <header className={semTopo ? 'uso-controles' : 'ajustes-topo'}>
        {semTopo ? <span className="espaco" /> : <h2>{t('settings.usage.title')}</h2>}
        <span className="linha">
          <Segmentado
            rotulo={t('settings.usage.period')}
            valor={String(dias)}
            opcoes={[
              { valor: '1', texto: t('settings.usage.today') },
              { valor: '7', texto: t('settings.usage.days7') },
              { valor: '30', texto: t('settings.usage.days30') },
            ]}
            muda={(v) => setDias(Number(v))}
          />
          <Botao
            pequeno
            tipo="fantasma"
            icone="download"
            disabled={!diario.length}
            onClick={() =>
              baixaCsv(`uso-${dias}-dias.csv`, [
                ['dia', 'agente', 'execucoes', 'tokens_entrada', 'tokens_saida', 'custo_usd'],
                ...diario.map((d) => {
                  const c = custoDe(d.agenteId, d.entrada, d.saida)
                  return [
                    d.dia,
                    agenteDe(d.agenteId)?.nome ?? d.agenteId,
                    d.execucoes,
                    d.entrada,
                    d.saida,
                    c === null ? '' : c.toFixed(4),
                  ]
                }),
              ])
            }
          >
            CSV
          </Botao>
        </span>
      </header>
      <TetoDoMes />
      <div className="grade-numeros tres">
        <div className="cartao">
          <p className="numero-grande">{nenhumPreco ? t('settings.usage.noPrice') : dinheiro(custoTotal)}</p>
          <p className="discreto">
            {nenhumPreco
              ? t('settings.usage.fillPrices')
              : semPreco
                ? t('settings.usage.estimatedPartial')
                : t('settings.usage.estimated')}
          </p>
        </div>
        <div className="cartao">
          <p className="numero-grande">{execucoes}</p>
          <p className="discreto">
            {plural('settings.usage.runs', execucoes)}
            {locais ? t('settings.usage.runsFree', { n: locais }) : ''}
          </p>
        </div>
        <div className="cartao">
          <p className="numero-grande">{total.toLocaleString(screenLocale())}</p>
          <p className="discreto">{t('settings.usage.tokens')}</p>
        </div>
      </div>
      {dias > 1 && (
        <section className="cartao grafico-uso" aria-label={t('settings.usage.perDay')}>
          <h3 className="pequeno discreto">{t('settings.usage.perDay')}</h3>
          <div className="barras" style={{ gridTemplateColumns: `repeat(${pontos.length}, minmax(0, 1fr))` }}>
            {pontos.map((p) => (
              <div
                key={p.dia}
                className="barra-dia"
                title={t('settings.usage.dayTitle', {
                  dia: p.dia,
                  n: p.valor.toLocaleString(screenLocale()),
                })}
              >
                {pontos.length <= 14 && p.valor > 0 && <em className="barra-valor">{curto(p.valor)}</em>}
                <span style={{ height: `${Math.max(p.valor ? 4 : 0, (p.valor / maior) * 100)}%` }} />
              </div>
            ))}
          </div>
          <div
            className="barras-eixo discreto pequeno"
            style={{ gridTemplateColumns: `repeat(${pontos.length}, minmax(0, 1fr))` }}
          >
            {pontos.map((p, i) => (
              <span key={p.dia}>
                {i === pontos.length - 1
                  ? t('settings.usage.today.label')
                  : pontos.length <= 14 || i % 5 === 0
                    ? rotuloDia(p.dia)
                    : ''}
              </span>
            ))}
          </div>
        </section>
      )}
      <div className="lista-ajustes">
        {uso.length === 0 && <p className="discreto">{t('settings.usage.none')}</p>}
        {[...uso]
          .sort((a, b) => b.entrada + b.saida - (a.entrada + a.saida))
          .map((u) => {
            const a = agenteDe(u.agenteId)
            const parte = total ? ((u.entrada + u.saida) / total) * 100 : 0
            const c = custoDe(u.agenteId, u.entrada, u.saida)
            return (
              <div key={u.agenteId} className="linha-ajuste">
                <div className="linha">
                  {a && (
                    <Broto
                      cor={a.cor}
                      agenteId={a.id}
                      estado={a.estado}
                      expressao={a.expressao}
                      tamanho={36}
                    />
                  )}
                  <span className="item-textos">
                    <span className="item-nome">{a?.nome ?? t('settings.usage.archived')}</span>
                    <span className="item-sub">{a ? nomeDoModelo(a.provedor, a.modelo) : ''}</span>
                  </span>
                </div>
                <div className="barra-uso" aria-hidden="true">
                  <span style={{ width: `${parte}%` }} />
                </div>
                <span className="discreto uso-numeros">
                  {plural('settings.usage.line', u.execucoes, {
                    tokens: (u.entrada + u.saida).toLocaleString(screenLocale()),
                  })}
                  <strong>
                    {c === null
                      ? t('settings.usage.noPrice')
                      : c === 0
                        ? t('settings.usage.freeLocal')
                        : dinheiro(c)}
                  </strong>
                </span>
              </div>
            )
          })}
      </div>
      <PrecosProprios />
      <p className="discreto pequeno">{t('settings.usage.footnote')}</p>
    </>
  )
}
