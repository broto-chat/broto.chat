import { themeAccent, workspaceColors } from '@broto/tokens'
import { cost, type Permission, screenLocale, symbolOfId, WORKSPACE_SHAPES } from '@broto/types'
import { type CSSProperties, useMemo, useState } from 'react'
import { api, type DayUsage } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { modelName } from '../../common/Model'
import { SECTION_PERMISSION } from '../../common/sectionPermissions'
import { useLoad } from '../../hooks/load'
import { Broto } from '../../primitives/Broto'
import { Button, Segmented } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { Line } from '../../primitives/Line'
import { PageWithNav } from '../../primitives/Page'
import { ChooseIcon, profileCode, readProfile } from '../../primitives/ProfileIcon'
import { Failure, Skeleton } from '../../primitives/States'
import { WorkspaceMark } from '../../primitives/WorkspaceMark'
import {
  AccountSection,
  AppearanceSection,
  NotificationsSection,
  smallPhoto,
  WorkspaceSection,
} from './Account'
import { AgentPatterns } from './AgentPatterns'
import { AutonomySection } from './AutonomySection'
import { useAdjustWorkspace } from './adjustWorkspace'
import { AiSection } from './ai/AiAndUsage'
import { loadState } from './ai/loadState'
import { AppsSection } from './apps/Hub'
import { appBridge, ComputerSection } from './Computer'
import { FooterVersion } from './FooterVersion'
import { GeneralView } from './GeneralView'
import { HistorySection } from './HistorySection'
import { MachinesSection } from './Machines'
import { VaultSection } from './machines/Vault'
import { PeopleSection } from './PeopleSection'
import { ofPeriod } from './periodUsage'
import { RolesSection } from './Roles'
import { SsoSection } from './SsoSection'
import { ServerSection, useServerUpdate } from './server/Update'
import { settingsSearch } from './settingsIndex'
import { TeamSection } from './TeamSection'
import { Audit, dayLabel, downloadCsv, MonthCeiling, OwnPrices, short } from './UsageSection'
import { WhereItRuns } from './WhereItRuns'

const GROUPS: { titulo: Key; itens: [string, Key, string][] }[] = [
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

const NEEDS = SECTION_PERMISSION

const OLD: Record<string, [string, string?]> = {
  geral: ['workspace'],
  claude: ['ia', 'claude'],
  agentes: ['comportamento'],
  autonomia: ['comportamento', 'autonomia'],
  uso: ['ia', 'uso'],
  provedores: ['ia'],
  contas: ['ia'],
}

function WithoutAccess() {
  const { t } = useT()
  return (
    <div className="vazio-ajustes">
      <h2>{t('settings.noAccess.title')}</h2>
      <p className="discreto">{t('settings.noAccess.hint')}</p>
    </div>
  )
}

export function Settings({
  secao: requested,
  raiz = false,
  sub: requestedSub,
  id,
}: {
  secao: string
  raiz?: boolean
  sub?: string | undefined
  id?: string | undefined
}) {
  const { t } = useT()
  const [section, sub = requestedSub]: [string, string?] = OLD[requested] ?? [requested]
  const ws = useAppState((e) => e.ws) as string
  const permissionSet = useAppState((e) => e.painel?.permissoes) ?? []
  const can = (k: string) => !NEEDS[k] || permissionSet.includes(NEEDS[k] as Permission)
  const server = useServerUpdate().estado
  const withServer = !!server && server.modo !== 'nenhum'
  const [term, setTerm] = useState('')
  const canOpen = (path: string) =>
    can(path.split('/')[0] as string) &&
    can(path) &&
    (path !== 'servidor' || withServer) &&
    (path !== 'computador' || Boolean(appBridge()))
  const findings = settingsSearch(term, canOpen)
  const inMenu =
    section === 'comportamento' && sub === 'autonomia'
      ? 'autonomia'
      : section === 'ia' && sub === 'claude'
        ? 'claude'
        : section === 'cargos'
          ? 'pessoas'
          : section === 'auditoria'
            ? 'historico'
            : section
  return (
    <PageWithNav
      titulo={t('settings.page.title')}
      antes={
        <button type="button" className="ajustes-volta" onClick={() => go(`/w/${ws}`)}>
          <Icon nome="esquerda" tamanho={15} />
          {t('settings.page.backToTeam')}
        </button>
      }
      rodape={<FooterVersion />}
      topo={
        <label className="busca-ajustes-caixa">
          <Icon nome="busca" tamanho={15} />
          <input
            className="busca-ajustes"
            type="search"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setTerm('')
              if (e.key === 'Enter' && findings[0]) {
                go(`/w/${ws}/ajustes/${findings[0].caminho}`)
                setTerm('')
              }
            }}
            placeholder={t('settings.page.searchPlaceholder')}
            aria-label={t('settings.page.searchPlaceholder')}
          />
        </label>
      }
      atual={inMenu}
      raiz={raiz}
      ir={(k) => {
        setTerm('')
        go(`/w/${ws}/ajustes/${k}`)
      }}
      voltar={() => go(`/w/${ws}/ajustes`)}
      grupos={[
        ...GROUPS,
        {
          titulo: 'settings.nav.advanced' as Key,
          itens: [
            ['claude', 'settings.nav.claude', 'terminal'],
            ['onde', 'settings.nav.whereBrotoRuns', 'globo'],
            ...(withServer || section === 'servidor'
              ? [['servidor', 'settings.nav.server', 'servidor']]
              : []),
            ...(appBridge() || section === 'computador'
              ? [['computador', 'settings.nav.thisComputer', 'notebook']]
              : []),
          ] as [string, Key, string][],
        },
      ]
        .map((g) => ({
          titulo: t(g.titulo),
          itens: g.itens
            .filter(([k]) => can(k === 'autonomia' ? 'comportamento' : k === 'claude' ? 'ia' : k))
            .map(([k, nome, i]) => ({ chave: k, rotulo: t(nome), icone: i })),
        }))
        .flatMap((g) => (term.trim() ? [] : [g]))
        .concat(
          term.trim()
            ? [
                {
                  titulo: findings.length ? t('settings.page.found') : t('settings.page.nothingFound'),
                  itens: findings.map((a) => ({ chave: a.caminho, rotulo: t(a.titulo), icone: 'filtro' })),
                },
              ]
            : [],
        )}
    >
      <div className="ajustes-conteudo">
        {(!can(section) || (section === 'ia' && sub === 'uso' && !can('ia/uso'))) && <WithoutAccess />}
        {!can(section) || (section === 'ia' && sub === 'uso' && !can('ia/uso')) ? null : (
          <>
            {section === 'conta' && <AccountSection />}
            {section === 'aparencia' && <AppearanceSection />}
            {section === 'notificacoes' && <NotificationsSection />}
            {section === 'inicio' && <GeneralView />}
            {section === 'onde' && <WhereItRuns />}
            {section === 'workspace' && (
              <>
                <General />
                <WorkspaceSection />
              </>
            )}
            {section === 'comportamento' && (sub === 'autonomia' ? <AutonomySection /> : <AgentPatterns />)}
            {(section === 'ia' || section === 'claude') && (
              <AiSection sub={section === 'claude' ? 'claude' : sub} />
            )}
            {section === 'apps' && <AppsSection sub={sub} id={id} />}
            {section === 'github' && <AppsSection sub="github" />}
            {section === 'maquinas' && <MachinesSection />}
            {section === 'cofre' && <VaultSection />}
            {section === 'time' && <TeamSection />}
            {section === 'pessoas' && <PeopleSection aba={sub === 'convites' ? 'convites' : 'pessoas'} />}
            {section === 'cargos' && <RolesSection />}
            {section === 'sso' && <SsoSection />}
            {section === 'historico' && <HistorySection />}
            {section === 'auditoria' && <Audit />}
            {section === 'computador' && <ComputerSection />}
            {section === 'servidor' && <ServerSection />}
          </>
        )}
      </div>
    </PageWithNav>
  )
}

const TIMEZONE_NAME: Record<string, Key> = {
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

function ColorChoice({
  valor,
  desativado,
  muda,
}: {
  valor: string | null
  desativado: boolean
  muda: (color: string | null) => void
}) {
  const { t } = useT()
  const current = valor ?? workspaceColors[0].hex
  return (
    <div className="escolha-cor" role="radiogroup" aria-label={t('settings.identity.colorLabel')}>
      {workspaceColors.map((c, i) => {
        const marked = current === c.hex
        return (
          // biome-ignore lint/a11y/useSemanticElements: our own color swatch; the native radio does not show the color
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={marked}
            aria-label={i === 0 ? t('settings.identity.default', { nome: c.nome }) : c.nome}
            title={i === 0 ? t('settings.identity.default', { nome: c.nome }) : c.nome}
            disabled={desativado}
            className={`amostra-cor ${marked ? 'marcada' : ''}`}
            style={tinta(c.hex)}
            onClick={() => !marked && muda(i === 0 ? null : c.hex)}
          >
            {marked && <Icon nome="ok" tamanho={13} />}
          </button>
        )
      })}
    </div>
  )
}

const tinta = (hex: string) => {
  const t = themeAccent(hex, currentTheme())
  return { '--cor': t.acento, '--sobre-cor': t.sobreAcento } as CSSProperties
}

function currentTheme(): 'claro' | 'escuro' {
  const t = document.documentElement.getAttribute('data-tema')
  if (t === 'claro' || t === 'escuro') return t
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches
    ? 'claro'
    : 'escuro'
}

function General() {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const [nome, setName] = useState(panel?.workspace.nome ?? '')
  const [error, setError] = useState('')
  const [choosingSymbol, setChoosingSymbol] = useState(false)
  if (!panel) return null
  const ws = panel.workspace
  const can = panel.permissoes.includes('workspace.ajustes')
  const adjust = useAdjustWorkspace(setError)
  const timezoneName = (f: string) => {
    const key = TIMEZONE_NAME[f]
    return key ? t(key) : f
  }
  return (
    <>
      <header className="ajustes-topo">
        <h2>{t('settings.identity.title')}</h2>
        <p className="discreto">{t('settings.identity.hint')}</p>
      </header>
      {!can && <p className="aviso-linha atencao">{t('settings.identity.noPermission')}</p>}
      {error && <p className="erro-texto">{error}</p>}
      <section className="grupo-ajustes">
        <h3>{t('settings.identity.section')}</h3>
        <div className="lista-ajustes">
          <Line titulo={t('settings.identity.name.title')} texto={t('settings.identity.name.hint')}>
            <form
              className="linha"
              onSubmit={(e) => {
                e.preventDefault()
                adjust({ nome }, t('settings.identity.name.changed', { nome }), { nome: ws.nome })
              }}
            >
              <input
                value={nome}
                onChange={(e) => setName(e.target.value)}
                disabled={!can}
                aria-label={t('settings.identity.name.title')}
              />
              {nome !== ws.nome && (
                <Button pequeno type="submit">
                  {t('settings.identity.save')}
                </Button>
              )}
            </form>
          </Line>
          <Line titulo={t('settings.identity.logo.title')} texto={t('settings.identity.logo.hint')}>
            <span className="linha">
              <WorkspaceMark id={ws.id} simbolo={ws.ajustes.simbolo} logo={ws.ajustes.logo} tamanho={40} />
              {can && (
                <label className="botao botao-secundario botao-p arquivo-escolhe">
                  {ws.ajustes.logo ? t('settings.identity.logo.replace') : t('settings.identity.logo.upload')}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={async (e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      if (f)
                        adjust(
                          { ajustes: { logo: await smallPhoto(f, 128, 'image/png') } },
                          t('settings.identity.logo.changed'),
                          {
                            ajustes: { logo: ws.ajustes.logo ?? null },
                          },
                        )
                    }}
                  />
                </label>
              )}
              {can && ws.ajustes.logo && (
                <Button
                  pequeno
                  tipo="fantasma"
                  onClick={() =>
                    adjust({ ajustes: { logo: null } }, t('settings.identity.logo.removed'), {
                      ajustes: { logo: ws.ajustes.logo },
                    })
                  }
                >
                  {t('settings.identity.logo.remove')}
                </Button>
              )}
            </span>
          </Line>
          <Line
            titulo={t('settings.identity.symbol.title')}
            texto={ws.ajustes.logo ? t('settings.identity.symbol.kept') : t('settings.identity.symbol.shown')}
          >
            <span className="linha">
              <WorkspaceMark id={ws.id} simbolo={ws.ajustes.simbolo} tamanho={40} />
              {can && (
                <Button pequeno onClick={() => setChoosingSymbol(true)}>
                  {t('settings.identity.symbol.replace')}
                </Button>
              )}
            </span>
          </Line>
          {choosingSymbol && (
            <ChooseIcon
              titulo={t('settings.identity.symbol.pick')}
              atual={readProfile(ws.ajustes.simbolo) ?? symbolOfId(ws.id)}
              formas={WORKSPACE_SHAPES}
              fecha={() => setChoosingSymbol(false)}
              salva={(i) => {
                setChoosingSymbol(false)
                adjust({ ajustes: { simbolo: profileCode(i) } }, t('settings.identity.symbol.changed'), {
                  ajustes: { simbolo: ws.ajustes.simbolo ?? null },
                })
              }}
            />
          )}
          <Line titulo={t('settings.identity.color.title')} texto={t('settings.identity.color.hint')}>
            <ColorChoice
              valor={ws.ajustes.cor ?? null}
              desativado={!can}
              muda={(color) =>
                adjust({ ajustes: { cor: color } }, t('settings.identity.color.changed'), {
                  ajustes: { cor: ws.ajustes.cor ?? null },
                })
              }
            />
          </Line>
          <Line titulo={t('settings.identity.tz.title')} texto={t('settings.identity.tz.hint')}>
            <Choice
              rotulo={t('settings.identity.tz.title')}
              desativado={!can}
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
              ].map((f) => ({ valor: f, rotulo: timezoneName(f) }))}
              muda={(f) =>
                adjust(
                  { ajustes: { fuso: f } },
                  t('settings.identity.tz.changed', { fuso: timezoneName(f) }),
                  {
                    ajustes: { fuso: ws.ajustes.fuso },
                  },
                )
              }
            />
          </Line>
        </div>
      </section>
    </>
  )
}

export function Usage({ semTopo = false }: { semTopo?: boolean } = {}) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const panel = useAppState((e) => e.painel)
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const prices = panel?.workspace.ajustes.precos ?? {}
  const [days, setDays] = useState(7)
  const [loaded, setLoaded] = useState<{
    days: number
    byAgent: Awaited<ReturnType<typeof api.uso>>
    byDay: DayUsage[]
  } | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useLoad(
    (alive) => {
      setFailed(false)
      Promise.all([api.uso(ws, days), api.usoDiario(ws, days)])
        .then(([byAgent, byDay]) => {
          if (alive()) setLoaded({ days, byAgent, byDay })
        })
        .catch(() => {
          if (alive()) setFailed(true)
        })
    },
    [ws, days, attempt],
  )
  const current = ofPeriod(loaded, days)
  const usage = current?.byAgent ?? []
  const daily = current?.byDay
  const state = loadState(current, failed)
  const agentOf = (id: string) => agents.find((x) => x.id === id)
  const costOf = (agentId: string, input: number, output: number) => {
    const a = agentOf(agentId)
    return a ? cost(a.provedor, a.modelo, input, output, prices) : null
  }
  const total = usage.reduce((s, u) => s + u.entrada + u.saida, 0)
  const runs = usage.reduce((s, u) => s + u.execucoes, 0)
  const costs = usage.map((u) => costOf(u.agenteId, u.entrada, u.saida))
  const costTotal = costs.reduce<number>((s, c) => s + (c ?? 0), 0)
  const withoutPrice = costs.some((c) => c === null)
  const priceNone = costs.length > 0 && costs.every((c) => c === null)
  const local = usage
    .filter((u) => {
      const a = agentOf(u.agenteId)
      return a && (a.provedor === 'ollama' || a.provedor === 'demo')
    })
    .reduce((s, u) => s + u.execucoes, 0)

  const points = useMemo(() => {
    const byDay = new Map<string, number>()
    for (const d of daily ?? []) byDay.set(d.dia, (byDay.get(d.dia) ?? 0) + d.entrada + d.saida)
    const list: { dia: string; valor: number }[] = []
    const today = new Date()
    for (let i = Math.max(days, 1) - 1; i >= 0; i--) {
      const d = new Date(today)
      d.setDate(today.getDate() - i)
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      list.push({ dia: key, valor: byDay.get(key) ?? 0 })
    }
    return list
  }, [daily, days])
  const largest = Math.max(1, ...points.map((p) => p.valor))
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
          <Segmented
            rotulo={t('settings.usage.period')}
            valor={String(days)}
            opcoes={[
              { valor: '1', texto: t('settings.usage.today') },
              { valor: '7', texto: t('settings.usage.days7') },
              { valor: '30', texto: t('settings.usage.days30') },
            ]}
            muda={(v) => setDays(Number(v))}
          />
          <Button
            pequeno
            tipo="fantasma"
            icone="download"
            disabled={!daily?.length}
            onClick={() =>
              downloadCsv(`uso-${days}-dias.csv`, [
                ['dia', 'agente', 'execucoes', 'tokens_entrada', 'tokens_saida', 'custo_usd'],
                ...(daily ?? []).map((d) => {
                  const c = costOf(d.agenteId, d.entrada, d.saida)
                  return [
                    d.dia,
                    agentOf(d.agenteId)?.nome ?? d.agenteId,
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
          </Button>
        </span>
      </header>
      <MonthCeiling />
      {state === 'failed' ? (
        <Failure
          nivel="h3"
          titulo={t('settings.usage.loadFailed')}
          aoTentar={() => setAttempt((n) => n + 1)}
        />
      ) : state === 'loading' ? (
        <Skeleton rotulo={t('settings.usage.loading')} linhas={3} alturaMinima={140} />
      ) : (
        <>
          <div className="grade-numeros tres">
            <div className="cartao">
              <p className="numero-grande">{priceNone ? t('settings.usage.noPrice') : dinheiro(costTotal)}</p>
              <p className="discreto">
                {priceNone
                  ? t('settings.usage.fillPrices')
                  : withoutPrice
                    ? t('settings.usage.estimatedPartial')
                    : t('settings.usage.estimated')}
              </p>
            </div>
            <div className="cartao">
              <p className="numero-grande">{runs}</p>
              <p className="discreto">
                {plural('settings.usage.runs', runs)}
                {local ? t('settings.usage.runsFree', { n: local }) : ''}
              </p>
            </div>
            <div className="cartao">
              <p className="numero-grande">{total.toLocaleString(screenLocale())}</p>
              <p className="discreto">{t('settings.usage.tokens')}</p>
            </div>
          </div>
          {days > 1 && (
            <section className="cartao grafico-uso" aria-label={t('settings.usage.perDay')}>
              <h3 className="pequeno discreto">{t('settings.usage.perDay')}</h3>
              <div
                className="barras"
                style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
              >
                {points.map((p) => (
                  <div
                    key={p.dia}
                    className="barra-dia"
                    title={t('settings.usage.dayTitle', {
                      dia: p.dia,
                      n: p.valor.toLocaleString(screenLocale()),
                    })}
                  >
                    {points.length <= 14 && p.valor > 0 && <em className="barra-valor">{short(p.valor)}</em>}
                    <span style={{ height: `${Math.max(p.valor ? 4 : 0, (p.valor / largest) * 100)}%` }} />
                  </div>
                ))}
              </div>
              <div
                className="barras-eixo discreto pequeno"
                style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
              >
                {points.map((p, i) => (
                  <span key={p.dia}>
                    {i === points.length - 1
                      ? t('settings.usage.today.label')
                      : points.length <= 14 || i % 5 === 0
                        ? dayLabel(p.dia)
                        : ''}
                  </span>
                ))}
              </div>
            </section>
          )}
          <div className="lista-ajustes">
            {usage.length === 0 && <p className="discreto">{t('settings.usage.none')}</p>}
            {[...usage]
              .sort((a, b) => b.entrada + b.saida - (a.entrada + a.saida))
              .map((u) => {
                const a = agentOf(u.agenteId)
                const part = total ? ((u.entrada + u.saida) / total) * 100 : 0
                const c = costOf(u.agenteId, u.entrada, u.saida)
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
                        <span className="item-sub">{a ? modelName(a.provedor, a.modelo) : ''}</span>
                      </span>
                    </div>
                    <div className="barra-uso" aria-hidden="true">
                      <span style={{ width: `${part}%` }} />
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
        </>
      )}
      <OwnPrices />
      <p className="discreto pequeno">{t('settings.usage.footnote')}</p>
    </>
  )
}
