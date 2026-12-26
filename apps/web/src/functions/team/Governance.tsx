import { DEFAULT_LIMITS, limitOf, type PersonLimits, screenLocale } from '@broto/types'
import { useCallback, useMemo, useState } from 'react'
import { api, type TeamUsage } from '../../client/api'
import { go } from '../../client/route'
import { reload, useAppState } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { useLoad } from '../../hooks/load'
import { useNotices } from '../../hooks/notices'
import { useAfter } from '../../hooks/teamPackage'
import { useWhenChange } from '../../hooks/whenChange'
import { Broto } from '../../primitives/Broto'
import { Button, duration, Interruptor, Segmented } from '../../primitives/base'
import { Choice, NumberChoice } from '../../primitives/Choice'
import { Icon } from '../../primitives/Icon'
import { noticesNotify, notifyError } from '../../primitives/Notices'
import { AvatarPerson, DepartmentMark, dinheiro, ROLE_NAME, rolesOf } from '../../primitives/People'
import { PeopleListUsageBar } from './PeopleList'

type Range = 'perto' | 'no' | 'sem'

export function Governance() {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const [tab, setTab] = useState<'uso' | 'limites'>('uso')
  if (!panel) return null
  return (
    <section className="governanca">
      <div className="governanca-barra">
        <p className="discreto">
          {t('team.gov.intro')}{' '}
          {panel.permissoes.includes('custos.ver') && (
            <button type="button" className="link-botao" onClick={() => go(`/w/${ws}/settings/ai/usage`)}>
              {t('team.gov.usageLink')} <Icon nome="direita" tamanho={12} />
            </button>
          )}
        </p>
        <span className="espaco" />
        <Segmented
          rotulo={t('team.gov.tabsLabel')}
          valor={tab}
          muda={setTab}
          opcoes={[
            { valor: 'uso', texto: t('team.gov.tabUsage') },
            { valor: 'limites', texto: t('team.gov.tabLimits') },
          ]}
        />
      </div>
      {tab === 'uso' ? <UsageByPerson irLimites={() => setTab('limites')} /> : <Limits />}
    </section>
  )
}

const level = (g: number, l: number | null): Range | 'ok' =>
  l === null ? 'ok' : g >= l ? 'no' : g >= l * 0.8 ? 'perto' : 'ok'

function UsageByPerson({ irLimites }: { irLimites: () => void }) {
  const { t, plural } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const [days, setDays] = useState('0')
  const [role, setRole] = useState('')
  const [agent, setAgent] = useState('')
  const [range, setRange] = useState<Range | null>(null)
  const [usage, setUsage] = useState<TeamUsage | null>(null)
  const [order, setOrder] = useState<'gasto' | 'pedidos' | 'nome'>('gasto')

  const load = useCallback(
    () => api.usoEquipe(ws, Number(days)).then(setUsage).catch(notifyError),
    [ws, days],
  )
  useLoad(load, [load])
  const [changed, setChanged] = useState(0)
  useNotices((a) => {
    if (a.tipo === 'execucao' || a.tipo === 'membros') setChanged((n) => n + 1)
  })
  useAfter(load, changed ? 800 : null, [changed])

  const lines = useMemo(() => {
    if (!usage || !panel) return []
    return usage.pessoas
      .map((u) => ({ u, m: panel.membros.find((m) => m.id === u.pessoaId) }))
      .filter((x) => !!x.m)
      .filter(({ m }) => !role || m?.cargo === role || m?.cargos.includes(role))
      .filter(({ u }) => !agent || u.agentes.some((a) => a.agenteId === agent) || u.cuidaDe.includes(agent))
      .filter(
        ({ u }) => !range || (range === 'sem' ? u.pedidos === 0 : level(u.gastoMes, u.limite) === range),
      )
      .sort((a, b) =>
        order === 'nome'
          ? (a.m?.nome ?? '').localeCompare(b.m?.nome ?? '')
          : order === 'pedidos'
            ? b.u.pedidos - a.u.pedidos
            : b.u.gasto - a.u.gasto,
      )
  }, [usage, panel, role, agent, range, order])

  if (!panel) return null
  if (!usage) return <p className="discreto carregando-equipe">{t('team.usage.loading')}</p>

  const account = (f: Range) =>
    usage.pessoas.filter((u) => (f === 'sem' ? u.pedidos === 0 : level(u.gastoMes, u.limite) === f)).length
  const total = usage.pessoas.reduce((s, u) => s + u.gasto, 0)
  const month = new Date().toLocaleDateString(screenLocale(), { month: 'long' })
  const period =
    days === '0' ? month.charAt(0).toUpperCase() + month.slice(1) : t('team.usage.lastDays', { n: days })
  const nome = (id: string | null) =>
    panel.membros.find((m) => m.id === id)?.nome ?? t('team.usage.fallbackName')
  const hasLimit = usage.pessoas.some((u) => u.limite !== null)

  const exporting = () => {
    const cab = [
      t('team.usage.csv.person'),
      t('team.usage.csv.email'),
      t('team.usage.csv.roles'),
      t('team.usage.csv.requests'),
      t('team.usage.csv.spend'),
      t('team.usage.csv.monthSpend'),
      t('team.usage.csv.limit'),
      t('team.usage.csv.looksAfter'),
      t('team.usage.csv.created'),
    ]
    const body = lines.map(({ u, m }) => [
      m?.nome ?? '',
      m?.email ?? '',
      m ? rolesOf(m, panel.cargosTime) : '',
      u.pedidos,
      u.gasto.toFixed(4),
      u.gastoMes.toFixed(4),
      u.limite ?? '',
      u.cuidaDe.map((id) => panel.agentes.find((a) => a.id === id)?.nome).join(', '),
      u.criou,
    ])
    const csv = [cab, ...body]
      .map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' }))
    const el = document.createElement('a')
    el.href = url
    el.download = `${t('team.usage.csv.fileName')}-${new Date().toISOString().slice(0, 10)}.csv`
    el.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <header className="uso-topo">
        <div>
          <h2>
            {t('team.usage.title')}
            {!usage.todos && <span className="etiqueta papel-neutro">{t('team.usage.justYours')}</span>}
          </h2>
          <p className="discreto pequeno">
            {period} · {plural('team.count.people', usage.pessoas.length)} ·{' '}
            {t('team.usage.ofAi', { money: dinheiro(total) })}
          </p>
        </div>
        <span className="espaco" />
        {usage.todos && (
          <Button icone="download" pequeno onClick={exporting}>
            {t('team.usage.exportCsv')}
          </Button>
        )}
      </header>

      <div className="uso-filtros">
        <Choice
          rotulo={t('team.usage.period')}
          tamanho="p"
          valor={days}
          muda={setDays}
          opcoes={[
            { valor: '0', rotulo: t('team.usage.thisMonth') },
            { valor: '7', rotulo: t('team.usage.lastDays', { n: 7 }) },
            { valor: '30', rotulo: t('team.usage.lastDays', { n: 30 }) },
            { valor: '90', rotulo: t('team.usage.lastDays', { n: 90 }) },
          ]}
        />
        {usage.todos && (
          <>
            <Choice
              rotulo={t('team.usage.role')}
              tamanho="p"
              valor={role}
              muda={setRole}
              opcoes={[
                { valor: '', rotulo: t('team.usage.roleAll') },
                { valor: 'owner', rotulo: t('team.usage.owners') },
                { valor: 'admin', rotulo: t('team.usage.admins') },
                { valor: 'member', rotulo: t('team.usage.members') },
                ...panel.cargosTime.map((c) => ({
                  valor: c.id,
                  rotulo: c.nome,
                  marca: <DepartmentMark setor={c} />,
                })),
              ]}
            />
            <Choice
              rotulo={t('team.requests.agentLabel')}
              tamanho="p"
              valor={agent}
              muda={setAgent}
              opcoes={[
                { valor: '', rotulo: t('team.usage.agentAll') },
                ...panel.agentes.map((a) => ({
                  valor: a.id,
                  rotulo: a.nome,
                  marca: <Broto cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={16} />,
                })),
              ]}
            />
            {(
              [
                ['perto', 'team.usage.nearLimit'],
                ['no', 'team.usage.atLimit'],
                ['sem', 'team.usage.noUsage'],
              ] as [Range, Key][]
            ).map(([f, label]) => (
              <button
                key={f}
                type="button"
                aria-pressed={range === f}
                className={`pilula pilula-${f} ${range === f ? 'sel' : ''}`}
                onClick={() => setRange((x) => (x === f ? null : f))}
              >
                {t(label)} <span className="pilula-n">{account(f)}</span>
              </button>
            ))}
          </>
        )}
      </div>

      {!hasLimit && panel.permissoes.includes('workspace.ajustes') && (
        <button type="button" className="dica-faixa" onClick={irLimites}>
          <Icon nome="ajuda" tamanho={14} /> {t('team.usage.setLimit')}{' '}
          <strong>{t('team.gov.tabLimits')}</strong>
        </button>
      )}

      {usage.agora.length > 0 && (
        <section className="uso-agora" aria-label={t('team.usage.runningNow')}>
          <h3>
            <span className="ponto-estado ponto-ao-vivo" /> {t('team.usage.now')}{' '}
            <span className="discreto">{usage.agora.length}</span>
          </h3>
          <ul>
            {usage.agora.slice(0, 6).map((x) => {
              const a = panel.agentes.find((y) => y.id === x.agenteId)
              return (
                <li key={x.id}>
                  <button
                    type="button"
                    onClick={() => x.conversaId && go(`/w/${ws}/c/${x.conversaId}`)}
                    disabled={!x.conversaId}
                  >
                    {a && (
                      <Broto
                        cor={a.cor}
                        agenteId={a.id}
                        expressao={a.expressao}
                        estado={a.estado}
                        tamanho={18}
                      />
                    )}
                    <strong>
                      {x.pessoaId === eu ? t('team.map.you') : nome(x.pessoaId)} → {a?.nome ?? '?'}
                    </strong>
                    <span className="uso-agora-titulo">{x.titulo}</span>
                    <span className="discreto pequeno">
                      {x.estado === 'waiting'
                        ? t('team.usage.waitingOk')
                        : x.estado === 'queued'
                          ? t('team.usage.queued')
                          : t('team.usage.since', { time: duration(x.desde) })}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <div className="tabela-equipe tabela-uso">
        <div className="te-cabeca">
          <button type="button" className="te-ordena" onClick={() => setOrder('nome')}>
            {t('team.people.col.person')} {order === 'nome' && <Icon nome="baixo" tamanho={11} />}
          </button>
          <span className="te-so-largo">{t('team.usage.now')}</span>
          <button type="button" className="te-ordena" onClick={() => setOrder('pedidos')}>
            {t('team.usage.col.requests')} {order === 'pedidos' && <Icon nome="baixo" tamanho={11} />}
          </button>
          <span className="te-so-largo">{t('team.usage.col.mostUsed')}</span>
          <button type="button" className="te-ordena" onClick={() => setOrder('gasto')}>
            {days === '0' ? t('team.usage.col.monthUsage') : t('team.usage.col.periodUsage')}{' '}
            {order === 'gasto' && <Icon nome="baixo" tamanho={11} />}
          </button>
          <span className="te-so-largo">{t('team.people.col.looksAfter')}</span>
          <span className="te-so-largo">{t('team.usage.col.created')}</span>
        </div>
        {lines.length === 0 && <p className="te-vazio">{t('team.usage.nobody')}</p>}
        {lines.map(({ u, m }) => {
          if (!m) return null
          const running = usage.agora.find((x) => x.pessoaId === m.id && x.estado === 'running')
          const agentEntry = running ? panel.agentes.find((a) => a.id === running.agenteId) : null
          return (
            <div key={m.id} className="te-linha">
              <span className="te-agente">
                <AvatarPerson nome={m.nome} tamanho={28} voce={m.id === eu} />
                <span className="te-nomes">
                  <strong>{m.id === eu ? t('team.org.youSuffix', { name: m.nome }) : m.nome}</strong>
                  <span className="discreto pequeno">{rolesOf(m, panel.cargosTime)}</span>
                </span>
              </span>
              <span className="te-so-largo te-agora-texto">
                {agentEntry ? (
                  <>
                    {t('team.usage.with')} <strong>{agentEntry.nome}</strong>
                  </>
                ) : (
                  <span className="discreto">—</span>
                )}
              </span>
              <span className="te-num">{u.pedidos.toLocaleString(screenLocale())}</span>
              <span className="te-brotos te-so-largo">
                {u.agentes.length ? (
                  <span
                    className="pilha-brotos"
                    data-dica={u.agentes
                      .map(
                        (x) => `${panel.agentes.find((a) => a.id === x.agenteId)?.nome ?? '?'}: ${x.pedidos}`,
                      )
                      .join(' · ')}
                  >
                    {u.agentes.slice(0, 4).map((x) => {
                      const a = panel.agentes.find((y) => y.id === x.agenteId)
                      return a ? (
                        <Broto key={a.id} cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
                      ) : null
                    })}
                  </span>
                ) : (
                  <span className="discreto">—</span>
                )}
              </span>
              <span>
                <PeopleListUsageBar
                  gasto={days === '0' ? u.gastoMes : u.gasto}
                  limite={days === '0' ? u.limite : null}
                />
              </span>
              <span className="te-brotos te-so-largo">
                {u.cuidaDe.length ? (
                  <span
                    className="pilha-brotos"
                    data-dica={u.cuidaDe.map((id) => panel.agentes.find((a) => a.id === id)?.nome).join(', ')}
                  >
                    {u.cuidaDe.slice(0, 4).map((id) => {
                      const a = panel.agentes.find((y) => y.id === id)
                      return a ? (
                        <Broto key={a.id} cor={a.cor} agenteId={a.id} expressao={a.expressao} tamanho={22} />
                      ) : null
                    })}
                    {u.cuidaDe.length > 4 && <span className="chip-mais">+{u.cuidaDe.length - 4}</span>}
                  </span>
                ) : (
                  <span className="discreto">—</span>
                )}
              </span>
              <span className="te-num te-so-largo">{u.criou}</span>
            </div>
          )
        })}
      </div>
    </>
  )
}

const limitOptions = (value: number | null | undefined) =>
  value === undefined ? 'padrao' : value === null ? 'livre' : 'valor'

function Limits() {
  const { t } = useT()
  const panel = useAppState((e) => e.painel)
  const ws = useAppState((e) => e.ws) as string
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const saved = panel?.workspace.ajustes.limites ?? DEFAULT_LIMITS
  const [l, setL] = useState<PersonLimits>(saved)
  const [saving, setSaving] = useState(false)
  useWhenChange([saved], () => setL(saved))
  if (!panel) return null
  const can = panel.permissoes.includes('workspace.ajustes')
  const changed = JSON.stringify(l) !== JSON.stringify(saved)
  const my = panel.meuUso

  if (!can)
    return (
      <div className="cartao limites-leitura">
        <h2>{t('team.limits.yourLimit')}</h2>
        <PeopleListUsageBar gasto={my.gasto} limite={my.limite} />
        <p className="discreto pequeno">
          {my.limite === null
            ? t('team.limits.none')
            : t('team.limits.explain', {
                origin:
                  my.origem === 'pessoa'
                    ? t('team.limits.fromPerson')
                    : my.origem === 'cargo'
                      ? t('team.limits.fromRole')
                      : t('team.limits.fromDefault'),
                effect: my.noLimite === 'parar' ? t('team.limits.effectStop') : t('team.limits.effectWarn'),
              })}{' '}
          {t('team.limits.askAdmin')}
        </p>
      </div>
    )

  const save = async () => {
    setSaving(true)
    const before = saved
    try {
      await api.ajusta(ws, { ajustes: { limites: l } })
      await reload()
      noticesNotify(t('team.limits.saved'), {
        desfazer: async () => {
          await api.ajusta(ws, { ajustes: { limites: before } })
          await reload()
        },
      })
    } catch (e) {
      notifyError(e)
    } finally {
      setSaving(false)
    }
  }

  const roles = [
    { id: 'admin', nome: t('team.limits.roleAdmin'), cor: 'bleu' },
    { id: 'member', nome: t('team.limits.roleMember'), cor: 'vert' },
    ...panel.cargosTime,
  ]
  const withPerson = Object.keys(l.porPessoa)
  const withoutException = panel.membros.filter((m) => m.cargo !== 'owner' && !withPerson.includes(m.id))

  return (
    <div className="limites">
      <header className="uso-topo">
        <div>
          <h2>{t('team.limits.title')}</h2>
          <p className="discreto pequeno">{t('team.limits.hint')}</p>
        </div>
      </header>
      <div className="cartao limites-cartao">
        <LimitLine
          titulo={t('team.limits.default')}
          dica={t('team.limits.defaultHint')}
          valor={l.padrao}
          podeHerdar={false}
          muda={(v) => setL({ ...l, padrao: v ?? null })}
        />
        <div className="limite-linha">
          <span className="limite-titulo">
            {t('team.limits.atLimit')}
            <span className="discreto pequeno">{t('team.limits.atLimitHint')}</span>
          </span>
          <Choice
            rotulo={t('team.limits.atLimit')}
            tamanho="p"
            valor={l.noLimite}
            muda={(v) => setL({ ...l, noLimite: v })}
            opcoes={[
              {
                valor: 'parar',
                rotulo: t('team.limits.stop'),
                sub: t('team.limits.stopSub'),
              },
              { valor: 'avisar', rotulo: t('team.limits.warn'), sub: t('team.limits.warnSub') },
            ]}
          />
        </div>
        <div className="limite-linha">
          <span className="limite-titulo">
            {t('team.limits.warn80')}
            <span className="discreto pequeno">{t('team.limits.warn80Hint')}</span>
          </span>
          <Interruptor
            rotulo={t('team.limits.warn80')}
            ligado={l.aviso80}
            muda={(v) => setL({ ...l, aviso80: v })}
          />
        </div>

        <p className="limite-grupo">{t('team.limits.byRole')}</p>
        <p className="discreto pequeno limite-nota">{t('team.limits.byRoleHint')}</p>
        {roles.map((c) => (
          <LimitLine
            key={c.id}
            titulo={c.nome}
            marca={<DepartmentMark setor={c} />}
            valor={c.id in l.porCargo ? l.porCargo[c.id] : undefined}
            podeHerdar
            muda={(v) => {
              const byRole = { ...l.porCargo }
              if (v === undefined) delete byRole[c.id]
              else byRole[c.id] = v
              setL({ ...l, porCargo: byRole })
            }}
          />
        ))}

        <p className="limite-grupo">{t('team.limits.byPerson')}</p>
        {withPerson.length === 0 && (
          <p className="discreto pequeno limite-nota">{t('team.limits.noPersonal')}</p>
        )}
        {withPerson.map((id) => {
          const m = panel.membros.find((x) => x.id === id)
          if (!m) return null
          return (
            <LimitLine
              key={id}
              titulo={m.id === eu ? t('team.org.youSuffix', { name: m.nome }) : m.nome}
              marca={<AvatarPerson nome={m.nome} tamanho={18} />}
              valor={l.porPessoa[id]}
              podeHerdar
              textoHerdar={t('team.limits.removeException')}
              muda={(v) => {
                const byPerson = { ...l.porPessoa }
                if (v === undefined) delete byPerson[id]
                else byPerson[id] = v
                setL({ ...l, porPessoa: byPerson })
              }}
            />
          )
        })}
        {withoutException.length > 0 && (
          <div className="limite-linha">
            <Choice
              rotulo={t('team.limits.addException')}
              tamanho="p"
              valor=""
              vazio={t('team.limits.addException')}
              muda={(id) => {
                const m = panel.membros.find((x) => x.id === id)
                if (!m) return
                setL({ ...l, porPessoa: { ...l.porPessoa, [id]: limitOf(m, l).valor ?? 50 } })
              }}
              opcoes={withoutException.map((m) => ({
                valor: m.id,
                rotulo: m.nome,
                sub: ROLE_NAME[m.cargo],
                marca: <AvatarPerson nome={m.nome} tamanho={18} />,
              }))}
            />
          </div>
        )}
        <footer className="limites-rodape">
          {changed && <span className="discreto pequeno">{t('team.limits.unsaved')}</span>}
          <span className="espaco" />
          {changed && (
            <button type="button" className="botao botao-fantasma botao-p" onClick={() => setL(saved)}>
              {t('team.limits.discard')}
            </button>
          )}
          <Button tipo="principal" pequeno disabled={!changed || saving} onClick={save}>
            {saving ? t('team.common.saving') : t('team.common.save')}
          </Button>
        </footer>
      </div>
    </div>
  )
}

function LimitLine({
  titulo,
  dica,
  marca,
  valor,
  podeHerdar,
  textoHerdar,
  muda,
}: {
  titulo: string
  dica?: string
  marca?: React.ReactNode
  valor: number | null | undefined
  podeHerdar: boolean
  textoHerdar?: string
  muda: (v: number | null | undefined) => void
}) {
  const { t } = useT()
  const mode = limitOptions(valor)
  return (
    <div className="limite-linha">
      <span className="limite-titulo">
        <span className="limite-nome">
          {marca}
          {titulo}
        </span>
        {dica && <span className="discreto pequeno">{dica}</span>}
      </span>
      <span className="limite-controles">
        {mode === 'valor' && (
          <span className="limite-valor">
            <span className="discreto">{t('team.limits.currency')}</span>
            <NumberChoice
              rotulo={t('team.limits.rowLabel', { title: titulo })}
              valor={valor ?? 0}
              min={1}
              max={1_000_000}
              passo={5}
              muda={(v) => muda(v)}
            />
            <span className="discreto pequeno">{t('team.limits.perMonth')}</span>
          </span>
        )}
        <Choice
          rotulo={t('team.limits.rowChoice', { title: titulo })}
          tamanho="p"
          valor={mode}
          muda={(m) => muda(m === 'padrao' ? undefined : m === 'livre' ? null : (valor ?? 50))}
          opcoes={[
            ...(podeHerdar ? [{ valor: 'padrao', rotulo: textoHerdar ?? t('team.limits.useDefault') }] : []),
            { valor: 'livre', rotulo: t('team.limits.noLimit') },
            { valor: 'valor', rotulo: t('team.limits.limitIn') },
          ]}
        />
      </span>
    </div>
  )
}
