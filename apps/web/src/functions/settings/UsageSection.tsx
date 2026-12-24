import { type BrotoEvent, cost, hasPrice, screenLocale } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { reload, useEstado } from '../../client/store'
import { type Key, useT } from '../../common/i18n'
import { useLoad } from '../../hooks/load'
import { Broto } from '../../primitives/Broto'
import { Button, when } from '../../primitives/base'
import { Choice } from '../../primitives/Choice'
import { Icon, type IconName } from '../../primitives/Icon'
import { agentOption } from '../../primitives/options'
import { dinheiro } from '../../primitives/People'
import { PersonAvatar } from './Account'
import { HistoryTabs } from './HistoryTabs'
import { SettingsTop } from './SettingsTop'

export function downloadCsv(name: string, lines: (string | number)[][]) {
  const txt = lines
    .map((l) =>
      l.map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))).join(','),
    )
    .join('\n')
  const url = URL.createObjectURL(new Blob([`\ufeff${txt}`], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function useMonthSpent() {
  const panel = useEstado((e) => e.painel)
  const [spent, setSpent] = useState<number | null>(null)
  const ws = panel?.workspace
  useLoad(() => {
    if (!ws) return
    const start = new Date()
    start.setDate(1)
    const days = Math.max(1, Math.ceil((Date.now() - start.setHours(0, 0, 0, 0)) / 86_400_000))
    api
      .uso(ws.id, days)
      .then((u) =>
        setSpent(
          u.reduce((s, x) => {
            const a = panel?.agentes.find((y) => y.id === x.agenteId)
            return s + (a ? (cost(a.provedor, a.modelo, x.entrada, x.saida, ws.ajustes.precos) ?? 0) : 0)
          }, 0),
        ),
      )
      .catch(() => {})
  }, [ws, panel?.agentes])
  return spent
}

export function MonthSummary() {
  const { t } = useT()
  const ws = useEstado((e) => e.painel?.workspace)
  const spent = useMonthSpent()
  if (!ws || spent === null) return null
  const ceiling = ws.ajustes.tetoMensal
  const part = ceiling ? Math.min(100, (spent / ceiling) * 100) : 0
  return (
    <div className="aj-mes">
      <strong>{t('settings.cap.spent', { valor: dinheiro(spent) })}</strong>
      <small>{ceiling ? t('settings.cap.of', { teto: dinheiro(ceiling) }) : t('settings.cap.none')}</small>
      {ceiling ? (
        <div className={`barra-uso ${part >= 90 ? 'quase' : ''}`} aria-hidden="true">
          <span style={{ width: `${part}%` }} />
        </div>
      ) : (
        <span className="espaco" />
      )}
      <button type="button" className="tm-link" onClick={() => go(`/w/${ws.id}/ajustes/ia/uso`)}>
        {t('settings.cap.seeUsage')}
      </button>
    </div>
  )
}

export function MonthCeiling() {
  const { t } = useT()
  const panel = useEstado((e) => e.painel)
  const [value, setValue] = useState(
    panel?.workspace.ajustes.tetoMensal ? String(panel.workspace.ajustes.tetoMensal) : '',
  )
  const ws = panel?.workspace
  const spent = useMonthSpent()
  if (!panel || !ws) return null
  const ceiling = ws.ajustes.tetoMensal
  const can = panel.cargo !== 'member'
  const n = Number(value.replace(',', '.'))
  const valid = value === '' || (Number.isFinite(n) && n > 0)
  const changed = value === '' ? ceiling !== null : n !== ceiling
  const part = ceiling && spent !== null ? Math.min(100, (spent / ceiling) * 100) : 0
  return (
    <section className="cartao teto-mes">
      <div className="linha">
        <span className="item-textos">
          <span className="item-nome">{t('settings.cap.title')}</span>
          <span className="item-sub">
            {spent === null ? '…' : t('settings.cap.spent', { valor: dinheiro(spent) })}
            {ceiling ? t('settings.cap.of', { teto: dinheiro(ceiling) }) : t('settings.cap.none')}
          </span>
        </span>
        <span className="espaco" />
        <form
          className="linha"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!valid) return
            await api.ajusta(ws.id, { ajustes: { tetoMensal: value === '' ? null : n } })
            await reload()
          }}
        >
          <span className="prefixo-campo">US$</span>
          <input
            inputMode="decimal"
            value={value}
            disabled={!can}
            onChange={(e) => setValue(e.target.value)}
            placeholder={t('settings.cap.placeholder')}
            aria-label={t('settings.cap.label')}
            aria-invalid={!valid}
            className="campo-curto"
          />
          {changed && can && (
            <Button pequeno type="submit" disabled={!valid}>
              {t('settings.cap.save')}
            </Button>
          )}
        </form>
      </div>
      {ceiling ? (
        <div className={`barra-uso ${part >= 90 ? 'quase' : ''}`} aria-hidden="true">
          <span style={{ width: `${part}%` }} />
        </div>
      ) : null}
      <p className="discreto pequeno">{t('settings.cap.hint')}</p>
    </section>
  )
}

export function OwnPrices() {
  const { t } = useT()
  const panel = useEstado((e) => e.painel)
  const [edit, setEdit] = useState<Record<string, { entrada: string; saida: string }>>({})
  if (!panel) return null
  const ws = panel.workspace
  const prices = ws.ajustes.precos
  const models = [
    ...new Set(panel.agentes.filter((a) => !hasPrice(a.provedor, a.modelo)).map((a) => a.modelo)),
  ]
  if (!models.length) return null
  const can = panel.cargo !== 'member'
  return (
    <section className="grupo-ajustes">
      <h3>{t('settings.prices.title')}</h3>
      <div className="lista-ajustes">
        {models.map((m) => {
          const current = prices[m]
          const e = edit[m] ?? {
            entrada: current ? String(current.entrada) : '',
            saida: current ? String(current.saida) : '',
          }
          const num = (v: string) => Number(v.replace(',', '.'))
          const ok = e.entrada !== '' && e.saida !== '' && num(e.entrada) >= 0 && num(e.saida) >= 0
          return (
            <form
              key={m}
              className="linha-ajuste"
              onSubmit={async (ev) => {
                ev.preventDefault()
                if (!ok) return
                await api.ajusta(ws.id, {
                  ajustes: { precos: { ...prices, [m]: { entrada: num(e.entrada), saida: num(e.saida) } } },
                })
                await reload()
                setEdit(({ [m]: _, ...resto }) => resto)
              }}
            >
              <div className="item-textos">
                <span className="item-nome">{m}</span>
                <span className="item-sub">{t('settings.prices.hint')}</span>
              </div>
              <input
                inputMode="decimal"
                className="campo-curto"
                value={e.entrada}
                disabled={!can}
                placeholder={t('settings.prices.input')}
                aria-label={t('settings.prices.inputLabel', { modelo: m })}
                onChange={(x) => setEdit((d) => ({ ...d, [m]: { ...e, entrada: x.target.value } }))}
              />
              <input
                inputMode="decimal"
                className="campo-curto"
                value={e.saida}
                disabled={!can}
                placeholder={t('settings.prices.output')}
                aria-label={t('settings.prices.outputLabel', { modelo: m })}
                onChange={(x) => setEdit((d) => ({ ...d, [m]: { ...e, saida: x.target.value } }))}
              />
              {edit[m] && can && (
                <Button pequeno type="submit" disabled={!ok}>
                  {t('settings.prices.save')}
                </Button>
              )}
            </form>
          )
        })}
      </div>
    </section>
  )
}

export const short = (n: number) =>
  n >= 1_000_000
    ? `${(n / 1_000_000).toLocaleString(screenLocale(), { maximumFractionDigits: 1 })} mi`
    : n >= 1000
      ? `${Math.round(n / 1000)} mil`
      : String(n)

export const dayLabel = (d?: string) => {
  if (!d) return ''
  const [a, m, day] = d.split('-').map(Number)
  return new Date(a ?? 0, (m ?? 1) - 1, day ?? 1)
    .toLocaleDateString(screenLocale(), { day: 'numeric', month: 'short' })
    .replace(' de ', ' ')
    .replace('.', '')
}

const AUDIT_GROUPS: { chave: string; rotulo: Key; icone: IconName; prefixos: string[] }[] = [
  { chave: 'tudo', rotulo: 'settings.audit.group.all', icone: 'historico', prefixos: [] },
  {
    chave: 'aprovacoes',
    rotulo: 'settings.audit.group.approvals',
    icone: 'cadeado',
    prefixos: ['aprovacao.'],
  },
  {
    chave: 'agentes',
    rotulo: 'settings.audit.group.agents',
    icone: 'bot',
    prefixos: ['agente.', 'memoria.', 'habilidade.'],
  },
  {
    chave: 'trabalho',
    rotulo: 'settings.audit.group.work',
    icone: 'tarefas',
    prefixos: ['tarefa.', 'rotina.', 'entrega.'],
  },
  {
    chave: 'seguranca',
    rotulo: 'settings.audit.group.security',
    icone: 'escudo',
    prefixos: ['segredo.', 'cofre.', 'pessoa.', 'conexao.', 'maquina.'],
  },
]

const eventIcon = (type: string) =>
  AUDIT_GROUPS.find((g) => g.prefixos.some((p) => type.startsWith(p)))?.icone ?? 'historico'

export function Audit() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const panel = useEstado((e) => e.painel)
  const [events, setEvents] = useState<BrotoEvent[]>([])
  const [group, setGroup] = useState('tudo')
  const [period, setPeriod] = useState('30')
  const [actor, setActor] = useState('')
  useLoad(() => {
    const since = period === 'tudo' ? undefined : Date.now() - Number(period) * 86_400_000
    api
      .auditoria(ws, { ...(since ? { desde: since } : {}), ...(actor ? { ator: actor } : {}) })
      .then(setEvents)
      .catch(() => {})
  }, [ws, period, actor])
  const g = AUDIT_GROUPS.find((x) => x.chave === group)
  const list = events.filter((e) => !g?.prefixos.length || g.prefixos.some((p) => e.tipo.startsWith(p)))
  const author = (e: BrotoEvent) => {
    if (e.atorTipo === 'agent') {
      const a = panel?.agentes.find((x) => x.id === e.atorId)
      return a ? (
        <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={28} />
      ) : (
        <span className="avatar-pessoa pequeno">?</span>
      )
    }
    const m = panel?.membros.find((x) => x.id === e.atorId)
    return m ? <PersonAvatar nome={m.nome} tamanho={28} /> : <span className="avatar-pessoa pequeno">·</span>
  }
  const name = (e: BrotoEvent) =>
    e.atorTipo === 'agent'
      ? panel?.agentes.find((a) => a.id === e.atorId)?.nome
      : panel?.membros.find((m) => m.id === e.atorId)?.nome
  return (
    <>
      <SettingsTop titulo={t('settings.history.title')} texto={t('settings.history.hint')}>
        <Button
          pequeno
          tipo="fantasma"
          icone="download"
          disabled={!list.length}
          onClick={() =>
            downloadCsv('auditoria.csv', [
              ['quando', 'quem', 'tipo', 'o_que'],
              ...list.map((e) => [
                new Date(e.criadoEm).toISOString(),
                name(e) ?? t('settings.audit.system'),
                e.tipo,
                e.resumo,
              ]),
            ])
          }
        >
          CSV
        </Button>
      </SettingsTop>
      <HistoryTabs atual="auditoria" />
      <div className="linha filtros-linha margem-baixo">
        <Choice
          rotulo={t('settings.audit.period')}
          tamanho="p"
          valor={period}
          opcoes={[
            { valor: '1', rotulo: t('settings.audit.last24h') },
            { valor: '7', rotulo: t('settings.audit.last7d') },
            { valor: '30', rotulo: t('settings.audit.last30d') },
            { valor: '90', rotulo: t('settings.audit.last90d') },
            { valor: 'tudo', rotulo: t('settings.audit.sinceStart') },
          ]}
          muda={setPeriod}
        />
        <Choice
          rotulo={t('settings.audit.who')}
          tamanho="p"
          valor={actor}
          opcoes={[
            { valor: '', rotulo: t('settings.audit.everyone') },
            ...(panel?.membros ?? []).map((m) => ({
              valor: m.id,
              rotulo: m.nome,
              grupo: t('settings.audit.people'),
              marca: <PersonAvatar nome={m.nome} tamanho={20} />,
            })),
            ...(panel?.agentes ?? []).map((a) => ({ ...agentOption(a), grupo: t('settings.audit.agents') })),
          ]}
          muda={setActor}
        />
      </div>
      <div className="filtros">
        {AUDIT_GROUPS.map((x) => (
          <button
            key={x.chave}
            type="button"
            className={`pilula ${group === x.chave ? 'sel' : ''}`}
            onClick={() => setGroup(x.chave)}
          >
            {t(x.rotulo)}
          </button>
        ))}
      </div>
      <div className="lista-ajustes">
        {list.length === 0 && <p className="discreto">{t('settings.audit.empty')}</p>}
        {list.map((e) => (
          <div key={e.id} className="linha-ajuste linha-auditoria">
            {author(e)}
            <div className="item-textos">
              <span className="item-nome">{e.resumo}</span>
              <span className="item-sub">
                {name(e) ?? t('settings.audit.system')} · {when(e.criadoEm)}
              </span>
            </div>
            <span className="auditoria-tipo" title={e.tipo}>
              <Icon nome={eventIcon(e.tipo)} tamanho={15} />
            </span>
          </div>
        ))}
      </div>
    </>
  )
}
